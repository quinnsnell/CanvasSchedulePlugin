import { describe, it, expect, vi, afterEach } from 'vitest';
import worker, { isAllowedCanvasHost, isAllowedOrigin } from '../../cors-proxy/worker.js';

const env = { EXTRA_CANVAS_HOSTS: 'canvas.school.edu', PLANNER_ORIGINS: 'https://quinnsnell.github.io' };
afterEach(() => vi.unstubAllGlobals());

describe('worker allow-lists', () => {
  it('accepts Canvas hosts only', () => {
    expect(isAllowedCanvasHost('byu.instructure.com', env)).toBe(true);
    expect(isAllowedCanvasHost('canvas.school.edu', env)).toBe(true);
    expect(isAllowedCanvasHost('evil.example', env)).toBe(false);
    expect(isAllowedCanvasHost('instructure.com.evil.example', env)).toBe(false);
    expect(isAllowedCanvasHost('evil.example/x.instructure.com', env)).toBe(false);
  });
  it('accepts the planner origin and localhost', () => {
    expect(isAllowedOrigin('https://quinnsnell.github.io', env)).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', env)).toBe(true);
    expect(isAllowedOrigin('https://evil.example', env)).toBe(false);
    expect(isAllowedOrigin(null, env)).toBe(false);
  });
});

describe('worker proxy', () => {
  it('refuses non-Canvas hosts without calling them', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    const r = await worker.fetch(new Request('https://w.dev/evil.example/api/v1/x'), env);
    expect(r.status).toBe(403);
    expect(await r.text()).toMatch(/Not an approved Canvas address/);
    expect(f).not.toHaveBeenCalled();
  });
  it('relays Canvas requests and echoes only allowed origins', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200 })));
    const ok = await worker.fetch(new Request('https://w.dev/byu.instructure.com/api/v1/courses', { headers: { Origin: 'https://quinnsnell.github.io' } }), env);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://quinnsnell.github.io');
    const other = await worker.fetch(new Request('https://w.dev/byu.instructure.com/api/v1/courses', { headers: { Origin: 'https://evil.example' } }), env);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('refuses calendar uploads for non-Canvas hosts', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    const r = await worker.fetch(new Request('https://w.dev/calendar/evil.example-123.ics', {
      method: 'PUT', headers: { Authorization: 'Bearer t' }, body: 'BEGIN:VCALENDAR' }), { ...env, ICAL_KV: {} });
    expect(r.status).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });
  it('does not treat a student role containing "ta" as a teacher', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      permissions: {}, enrollments: [{ type: 'student', role: 'Stats Student' }] }), { status: 200 })));
    const put = vi.fn();
    const r = await worker.fetch(new Request('https://w.dev/calendar/byu.instructure.com-123.ics', {
      method: 'PUT', headers: { Authorization: 'Bearer t' }, body: 'BEGIN:VCALENDAR' }), { ...env, ICAL_KV: { put } });
    expect(r.status).toBe(403);
    expect(put).not.toHaveBeenCalled();
  });
  it('keeps public calendar feeds open to any origin', async () => {
    const r = await worker.fetch(new Request('https://w.dev/calendar/byu.instructure.com-123.ics'),
      { ...env, ICAL_KV: { get: async () => 'BEGIN:VCALENDAR' } });
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});
