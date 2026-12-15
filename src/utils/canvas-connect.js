/**
 * Helpers that make connecting to Canvas forgiving for a first-time user.
 *
 *  - normalizeCanvasUrl: accept whatever they paste (a bare host, a course
 *    page, a URL with a trailing slash) and return the site's origin, plus
 *    the course id when the pasted page names one.
 *  - tokenPageUrl: where in Canvas a personal access token is made.
 *  - friendlyCanvasError: turn "Canvas 401: {json}" into a sentence that
 *    says what to do.
 */

export function normalizeCanvasUrl(input) {
  let raw = String(input || '').trim();
  if (!raw) return { baseUrl: '', courseId: null };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let u;
  try { u = new URL(raw); } catch { return { baseUrl: '', courseId: null }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { baseUrl: '', courseId: null };
  const m = u.pathname.match(/\/courses\/(\d+)(?:\/|$)/);
  return { baseUrl: `https://${u.host}`, courseId: m ? m[1] : null };
}

export function tokenPageUrl(baseUrl) {
  const { baseUrl: base } = normalizeCanvasUrl(baseUrl);
  return base ? `${base}/profile/settings` : null;
}

export function friendlyCanvasError(message) {
  const msg = String(message || '');
  if (/not an approved canvas address/i.test(msg)) {
    return 'This Canvas address is not on the planner\'s list yet. Check it, or email snell@cs.byu.edu to have it added.';
  }
  const m = msg.match(/Canvas (\d{3})/);
  const status = m ? Number(m[1]) : null;
  if (status === 401) return 'Canvas did not accept the token. It may be mistyped, expired or deleted. Make a new one and paste it again.';
  if (status === 403 && /rate limit/i.test(msg)) return 'Canvas is limiting requests right now. Wait a minute and try again.';
  if (status === 403) return 'Canvas refused the request. Check that you are a teacher in this course, then try again.';
  if (status === 404) return 'Canvas could not find that. Check the Canvas address and the course.';
  if (status === 406) return 'Your school\'s firewall turned the request away. Email snell@cs.byu.edu with your Canvas address.';
  if (status && status >= 500) return `Canvas had a problem (${status}). Try again in a few minutes.`;
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return 'Could not reach Canvas. Check the Canvas address and your internet connection.';
  }
  return msg || 'Something went wrong talking to Canvas.';
}
