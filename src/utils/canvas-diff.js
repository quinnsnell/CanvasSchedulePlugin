/**
 * canvasChangesBetween — what Canvas needs to hear about when the planner
 * jumps from one state to another without going through the normal edit
 * handlers (i.e. undo / redo). Each edit handler pushes its own change to
 * Canvas; undo/redo replace the whole state, so we diff the two states and
 * replay only the Canvas-synced fields:
 *
 *   - module names       (Canvas-linked module headers + sidebar list)
 *   - assignment titles
 *   - assignment due date / time
 *   - assignment published flag
 *
 * Items present in only one state are skipped: a Canvas delete is
 * irreversible, and creations happen in Canvas itself.
 */

import { moduleCanvasId, moduleTitle } from './modules.js';

/** Local-time due datetime the planner sends to Canvas (default 11:59 PM). */
export function dueAtFor(date, time) {
  return new Date(`${date}T${time || '23:59'}:00`).toISOString();
}

/** Map Canvas module id -> name from placed headers and the sidebar list. */
function moduleNames(s) {
  const out = new Map();
  for (const m of s?.canvas?.modules || []) out.set(m.id, m.name);
  for (const v of Object.values(s?.modules || {})) {
    const id = moduleCanvasId(v);
    if (id) out.set(id, moduleTitle(v));
  }
  return out;
}

/**
 * @returns {Array<
 *   {kind:'moduleName', canvasId, name} |
 *   {kind:'title', canvasId, title} |
 *   {kind:'due', canvasId, dueAt} |
 *   {kind:'published', canvasId, published}
 * >}
 */
export function canvasChangesBetween(before, after) {
  if (!before || !after) return [];
  if (String(before.canvas?.courseId || '') !== String(after.canvas?.courseId || '')) return [];
  const changes = [];

  const mb = moduleNames(before);
  for (const [id, name] of moduleNames(after)) {
    if (mb.has(id) && mb.get(id) !== name && name) changes.push({ kind: 'moduleName', canvasId: id, name });
  }

  for (const [id, a] of Object.entries(after.items || {})) {
    const b = before.items?.[id];
    if (!b || a.type !== 'assign' || !a.canvasId || a.canvasId !== b.canvasId) continue;
    if (a.title && a.title !== b.title) changes.push({ kind: 'title', canvasId: a.canvasId, title: a.title });
    if (a.dueDate && (a.dueDate !== b.dueDate || (a.dueTime || null) !== (b.dueTime || null))) {
      changes.push({ kind: 'due', canvasId: a.canvasId, dueAt: dueAtFor(a.dueDate, a.dueTime) });
    }
    if ('published' in a && a.published !== b.published && typeof a.published === 'boolean') {
      changes.push({ kind: 'published', canvasId: a.canvasId, published: a.published });
    }
  }
  return changes;
}
