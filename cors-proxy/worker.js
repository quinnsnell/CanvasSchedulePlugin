// Cloudflare Worker: CORS proxy for Canvas LMS API + .ics subscription feed.
//
// Two responsibilities, one worker:
//
// 1. Canvas CORS proxy (any path NOT starting with /calendar/)
//    Usage: https://<worker>.workers.dev/<canvas-host>/api/v1/...
//
// 2. Public .ics subscription feed (path /calendar/<courseKey>.ics)
//    - GET → returns the latest .ics from KV with public CORS + text/calendar
//    - PUT → upload latest .ics. Auth: Authorization: Bearer <canvas-pat>.
//            The worker validates the PAT against Canvas itself by calling
//            GET /api/v1/courses/<courseId>?include[]=permissions and
//            checking the user has teacher-level permissions on that course.
//            No shared upload secret — each professor uses their own PAT.
//
//    The planner calls PUT on every Publish; calendar apps (Google/Apple/
//    Outlook) poll GET periodically and pick up changes automatically.
//
// Setup checklist (see wrangler.toml for binding placeholders):
//   1. wrangler kv:namespace create ICAL_KV
//      → copy the returned id into wrangler.toml [[kv_namespaces]] block
//   2. wrangler deploy
//   (No worker secret needed — auth is per-professor via their Canvas PAT.)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
};

// ── Who may use this worker ────────────────────────────────────
//
// Canvas hosts: any *.instructure.com site, plus custom domains listed in
// the EXTRA_CANVAS_HOSTS var (comma-separated, set in wrangler.toml).
// Without this the worker relayed to any host, and the calendar upload
// check could be satisfied by a fake "Canvas" server.
//
// Browser origins: the planner's own pages (PLANNER_ORIGINS var, plus
// localhost for development). Other web pages get no CORS headers, so a
// browser won't let them read responses. Public calendar feeds (GET
// /calendar/*) stay open to everyone.

const DEFAULT_PLANNER_ORIGINS = ['https://quinnsnell.github.io'];

function listVar(v) {
  return String(v || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
}

export function isAllowedCanvasHost(host, env) {
  const h = String(host || '').toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(h) || h.startsWith('.') || h.includes('..')) return false;
  if (h.endsWith('.instructure.com')) return true;
  return listVar(env?.EXTRA_CANVAS_HOSTS).includes(h);
}

export function isAllowedOrigin(origin, env) {
  if (!origin) return false;
  const o = origin.toLowerCase();
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return true;
  const allowed = listVar(env?.PLANNER_ORIGINS);
  return (allowed.length ? allowed : DEFAULT_PLANNER_ORIGINS).includes(o);
}

/** CORS headers for planner requests: echo the origin only when it is allowed. */
function plannerCors(request, env) {
  const origin = request.headers.get('Origin');
  const h = {
    'Access-Control-Allow-Methods': CORS_HEADERS['Access-Control-Allow-Methods'],
    'Access-Control-Allow-Headers': CORS_HEADERS['Access-Control-Allow-Headers'],
    Vary: 'Origin',
  };
  if (isAllowedOrigin(origin, env)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function notApprovedHost(host, cors) {
  return new Response(
    `Not an approved Canvas address: ${host}. Ask the planner's maintainer to add it to EXTRA_CANVAS_HOSTS.`,
    { status: 403, headers: cors },
  );
}

// Canvas began enforcing a User-Agent header on API requests in 2026.
// Requests without a UA get a 403 "Not Authorized — you have not provided
// a valid user agent" HTML response. Send an identifying UA on every
// worker-originated fetch to Canvas. Keep it plain — including a URL or
// parentheses triggers WAF/bot-detection rules at some Canvas installs.
// See https://community.canvaslms.com/t5/Canvas-LMS-Blog/Enforcing-User-Agent-Header-for-Canvas-API-Requests/ba-p/658205
const CANVAS_USER_AGENT = 'CanvasSchedulePlanner/1.0';

// Cap KV writes at 512 KB. iCal feeds for a normal semester run well under
// 50 KB; anything over half a meg is almost certainly junk or abuse.
const MAX_ICAL_BYTES = 512 * 1024;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isCalendar = url.pathname.startsWith('/calendar/');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: isCalendar ? CORS_HEADERS : plannerCors(request, env) });
    }

    if (isCalendar) {
      return handleCalendar(request, env, url);
    }

    return handleProxy(request, url, env);
  },
};

// ── Calendar feed ──────────────────────────────────────────────

async function handleCalendar(request, env, url) {
  // /calendar/<courseKey>.ics  →  courseKey = "byu.instructure.com-12345"
  // courseKey format: <canvas-host>-<courseId>. Canvas hosts may contain
  // hyphens (e.g. my-school.instructure.com), so we rsplit on the last
  // hyphen and require the trailing portion to be a numeric courseId.
  const raw = url.pathname.slice('/calendar/'.length).replace(/\.ics$/i, '');
  if (!raw || raw.includes('/')) {
    return new Response('Bad request', { status: 400, headers: CORS_HEADERS });
  }
  const courseKey = decodeURIComponent(raw);

  if (!env.ICAL_KV) {
    return new Response('KV not configured', { status: 500, headers: CORS_HEADERS });
  }

  if (request.method === 'GET') {
    const ics = await env.ICAL_KV.get(courseKey);
    if (!ics) return new Response('Not found', { status: 404, headers: CORS_HEADERS });
    return new Response(ics, {
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'text/calendar; charset=utf-8',
        // Five-minute edge cache. Calendar clients poll on their own
        // schedule (hours to a day) — short edge TTL just smooths bursts.
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  if (request.method === 'PUT') {
    // Parse courseKey into <host> + <courseId>.
    const m = /^(.+)-(\d+)$/.exec(courseKey);
    if (!m) {
      return new Response('Bad courseKey format', { status: 400, headers: CORS_HEADERS });
    }
    const [, canvasHost, courseId] = m;
    if (!isAllowedCanvasHost(canvasHost, env)) return notApprovedHost(canvasHost, CORS_HEADERS);

    // Per-professor auth: validate the bearer token against Canvas itself.
    const auth = request.headers.get('Authorization') || '';
    if (!/^Bearer\s+\S+/i.test(auth)) {
      return new Response('Missing Authorization: Bearer <canvas-pat>', { status: 401, headers: CORS_HEADERS });
    }
    // Forward the caller's full header set — BYU's WAF fingerprints on
    // more than just UA (Sec-Fetch-*, Accept-Encoding, etc.). handleProxy
    // works because it carries the browser's full request; the Canvas
    // permission check needs the same treatment.
    const check = await canUserManageCourse(canvasHost, courseId, auth, request.headers);
    if (!check.ok) {
      return new Response(
        `Forbidden — Canvas PAT does not have teacher-level access to this course\n\n` +
        `Canvas check details:\n${check.detail}`,
        { status: 403, headers: CORS_HEADERS }
      );
    }

    const body = await request.text();
    if (body.length > MAX_ICAL_BYTES) {
      return new Response('Too large', { status: 413, headers: CORS_HEADERS });
    }
    if (!body.startsWith('BEGIN:VCALENDAR')) {
      return new Response('Not an iCal payload', { status: 415, headers: CORS_HEADERS });
    }
    await env.ICAL_KV.put(courseKey, body);
    return new Response('OK', { status: 200, headers: CORS_HEADERS });
  }

  return new Response('Method not allowed', { status: 405, headers: CORS_HEADERS });
}

/**
 * Ask Canvas whether the bearer-token holder has teacher-level access
 * on the given course. Belt-and-suspenders: accept if EITHER a known
 * teacher-level permission is true OR the user's enrollment in this
 * course is teacher/ta/designer. Different Canvas versions expose
 * different permission keys, so the enrollment fallback is the safety
 * net for instances that don't return the perm keys we expect.
 *
 * Returns { ok, detail }; detail describes what was seen so a 403
 * response can surface it for debugging.
 */
async function canUserManageCourse(canvasHost, courseId, authHeader, callerHeaders) {
  const apiUrl = `https://${canvasHost}/api/v1/courses/${courseId}?include[]=permissions&include[]=enrollments`;
  // Rebuild the header set from the browser request, stripping only the
  // ones that must be re-derived for the new destination (Host) or that
  // would confuse Canvas (Content-Type — this is a GET). Force our own
  // Authorization in case the caller sent something different.
  const outboundHeaders = new Headers(callerHeaders || {});
  outboundHeaders.delete('host');
  outboundHeaders.delete('content-type');
  outboundHeaders.delete('content-length');
  outboundHeaders.set('Authorization', authHeader);
  if (!outboundHeaders.has('User-Agent')) {
    outboundHeaders.set('User-Agent', CANVAS_USER_AGENT);
  }
  if (!outboundHeaders.has('Accept')) {
    outboundHeaders.set('Accept', '*/*');
  }
  let resp;
  try {
    resp = await fetch(apiUrl, { headers: outboundHeaders });
  } catch (e) {
    return { ok: false, detail: `network error: ${e.message}` };
  }
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    return { ok: false, detail: `Canvas returned ${resp.status} ${resp.statusText} for ${apiUrl}\n${body.slice(0, 500)}` };
  }
  let data;
  try { data = await resp.json(); } catch (e) {
    return { ok: false, detail: `Canvas response not JSON: ${e.message}` };
  }

  const perms = data?.permissions || {};
  const permKeys = ['manage_content', 'manage_course_content_edit', 'manage_assignments',
                    'manage_assignments_edit', 'manage_calendar', 'update'];
  const truePermKeys = permKeys.filter((k) => perms[k] === true);

  const enrollments = Array.isArray(data?.enrollments) ? data.enrollments : [];
  // Exact enrollment types only. (A substring match on "ta" let custom
  // student roles such as "Stats Student" through.)
  const TEACHING = new Set(['teacher', 'teacherenrollment', 'ta', 'taenrollment', 'designer', 'designerenrollment']);
  const teacherEnroll = enrollments.find((e) => TEACHING.has(String(e?.type || '').toLowerCase()));

  if (truePermKeys.length > 0) {
    return { ok: true, detail: `permissions: ${truePermKeys.join(',')}` };
  }
  if (teacherEnroll) {
    return { ok: true, detail: `enrollment: ${teacherEnroll.type || teacherEnroll.role}` };
  }

  return {
    ok: false,
    detail:
      `permissions present: ${Object.keys(perms).join(', ') || '(none)'}\n` +
      `permissions true: ${Object.entries(perms).filter(([, v]) => v === true).map(([k]) => k).join(', ') || '(none)'}\n` +
      `enrollment types: ${enrollments.map((e) => e.type || e.role).join(', ') || '(none)'}`,
  };
}

// ── Canvas API proxy ───────────────────────────────────────────

async function handleProxy(request, url, env) {
  const cors = plannerCors(request, env);
  const path = url.pathname.slice(1);
  const host = path.split('/')[0];
  const rest = path.slice(host.length);

  if (!host || !rest.startsWith('/api/v1')) {
    return new Response('Usage: /<canvas-host>/api/v1/...', { status: 400, headers: cors });
  }
  if (!isAllowedCanvasHost(host, env)) return notApprovedHost(host, cors);

  const target = `https://${host}${rest}${url.search}`;
  const headers = new Headers(request.headers);
  headers.delete('host');

  const resp = await fetch(target, {
    method: request.method,
    headers,
    body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
  });

  const responseHeaders = new Headers(resp.headers);
  responseHeaders.delete('Access-Control-Allow-Origin');
  for (const [k, v] of Object.entries(cors)) {
    responseHeaders.set(k, v);
  }

  return new Response(resp.body, {
    status: resp.status,
    headers: responseHeaders,
  });
}
