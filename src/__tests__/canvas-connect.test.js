import { describe, it, expect } from 'vitest';
import { normalizeCanvasUrl, tokenPageUrl, friendlyCanvasError } from '../utils/canvas-connect.js';

describe('normalizeCanvasUrl', () => {
  it('adds https and drops paths', () => {
    expect(normalizeCanvasUrl('byu.instructure.com')).toEqual({ baseUrl: 'https://byu.instructure.com', courseId: null });
    expect(normalizeCanvasUrl(' https://byu.instructure.com/ ')).toEqual({ baseUrl: 'https://byu.instructure.com', courseId: null });
  });
  it('picks the course id out of a pasted course page', () => {
    expect(normalizeCanvasUrl('https://canvas.school.edu/courses/12345/pages/schedule?x=1'))
      .toEqual({ baseUrl: 'https://canvas.school.edu', courseId: '12345' });
  });
  it('upgrades http and rejects junk', () => {
    expect(normalizeCanvasUrl('http://x.instructure.com').baseUrl).toBe('https://x.instructure.com');
    expect(normalizeCanvasUrl('')).toEqual({ baseUrl: '', courseId: null });
    expect(normalizeCanvasUrl('javascript:alert(1)').baseUrl).toBe('');
  });
});

describe('tokenPageUrl', () => {
  it('points at profile settings', () => {
    expect(tokenPageUrl('byu.instructure.com/courses/1')).toBe('https://byu.instructure.com/profile/settings');
    expect(tokenPageUrl('')).toBeNull();
  });
});

describe('friendlyCanvasError', () => {
  it('explains common statuses', () => {
    expect(friendlyCanvasError('Canvas 401: {"errors":[]}')).toMatch(/token/);
    expect(friendlyCanvasError('Canvas 403: Rate Limit Exceeded')).toMatch(/limiting/);
    expect(friendlyCanvasError('Canvas 403: forbidden')).toMatch(/teacher/);
    expect(friendlyCanvasError('Canvas 406: blocked')).toMatch(/firewall/);
    expect(friendlyCanvasError('Failed to fetch')).toMatch(/reach Canvas/);
    expect(friendlyCanvasError('Canvas 403: Not an approved Canvas address: evil.example')).toMatch(/list/);
  });
});
