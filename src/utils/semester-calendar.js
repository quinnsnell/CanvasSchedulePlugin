/**
 * Data helpers shared by the in-app SemesterCalendar sidebar and the
 * calendar in the published Canvas Page (render-schedule-html.js).
 */

import { itemKind } from './item-kind.js';

/** Display order of due kinds; also the top-to-bottom band order. */
export const DUE_KINDS = ['assign', 'quiz', 'test'];
export const DUE_KIND_LABEL = { assign: 'Assignment', quiz: 'Quiz', test: 'Test' };

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** [year, monthIndex] pairs spanning start..end ('YYYY-MM-DD') inclusive. */
export function monthsBetween(start, end) {
  if (!start || !end) return [];
  const [sy, sm] = start.split('-').map(Number);
  const [ey, em] = end.split('-').map(Number);
  const out = [];
  for (let y = sy, m = sm - 1; y < ey || (y === ey && m <= em - 1); ) {
    out.push([y, m]);
    if (++m > 11) { m = 0; y++; }
    if (out.length > 24) break; // guard against a bad date range
  }
  return out;
}

/** Leading blanks then day numbers for a Sunday-first month grid. */
export function monthCells(year, month) {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  return [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
}

/**
 * date -> { kinds: [...DUE_KINDS subset], titles: ['Quiz: X', ...] } for
 * every scheduled day with at least one assignment-type item.
 * `include(item)` can filter items out (e.g. unpublished ones).
 */
export function dueKindsByDate(state, include = () => true) {
  const groups = state.canvas?.assignmentGroups || {};
  const out = {};
  for (const [date, ids] of Object.entries(state.schedule || {})) {
    const kinds = new Set(); const titles = [];
    for (const id of ids) {
      const item = state.items?.[id];
      if (!item || !include(item)) continue;
      const k = itemKind(item, groups);
      if (!k) continue;
      kinds.add(k);
      titles.push(`${DUE_KIND_LABEL[k]}: ${item.title || 'Untitled'}`);
    }
    if (kinds.size) out[date] = { kinds: DUE_KINDS.filter((k) => kinds.has(k)), titles };
  }
  return out;
}

/** CSS background for a due day: one solid color, or hard-stop horizontal bands. */
export function bandGradient(colors) {
  if (colors.length === 1) return colors[0];
  const step = 100 / colors.length;
  const stops = colors.map((c, i) => `${c} ${+(i * step).toFixed(2)}% ${+((i + 1) * step).toFixed(2)}%`);
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}
