/**
 * Planner inbox — notes queued from outside the planner (Claude, via the
 * canvas-course-toolkit MCP server) in a `planner-inbox.json` file in the
 * course's Canvas Files. The toolbar Refresh downloads it and places each
 * note on its day.
 *
 * File format (version 1):
 *   {
 *     "version": 1,
 *     "notes": [
 *       { "id": "<unique>", "date": "YYYY-MM-DD", "text": "markdown-lite",
 *         "position": "end" | "start", "created_at": "<ISO>" },
 *       { "id": "<unique>", "op": "delete", "item_id": "<planner item id>",
 *         "expect_html": "<note html as published>", "date": "YYYY-MM-DD" }
 *     ]
 *   }
 * Entries without "op" are adds. Deletes only remove notes (never
 * assignments) whose HTML still matches what Claude saw, and run as their
 * own undo step.
 *
 * Notes are text, not HTML: anyone who can write course files could plant
 * this file, and the planner holds a Canvas token, so the planner renders
 * the text itself (escaping everything) instead of trusting markup.
 * Supported: blank-line paragraphs, "- " / "* " bullets, "1. " numbered
 * lists, **bold**, *italic*, `code`, and [label](url) links (http(s) or
 * Canvas-relative /courses/... only).
 *
 * Applied note ids are remembered in `state.inboxApplied`, so a refresh
 * never adds a note twice — even after the instructor deletes it — and the
 * MCP tool can prune notes the published schedule says were applied.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safeUrl(url) {
  const u = String(url).trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
  if (/^\/courses\/[^\s"'<>]*$/.test(u)) return u;
  return null;
}

/** Inline markup on one line of already-unescaped text. */
function inline(text) {
  // Pull links out first so their URLs aren't touched by emphasis rules.
  const parts = [];
  const re = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
  let last = 0; let m;
  while ((m = re.exec(text))) {
    parts.push({ t: text.slice(last, m.index) });
    const href = safeUrl(m[2]);
    parts.push(href ? { link: m[1], href } : { t: m[0] });
    last = m.index + m[0].length;
  }
  parts.push({ t: text.slice(last) });
  const emph = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return parts.map((p) => (p.link
    ? `<a href="${esc(p.href)}">${emph(p.link)}</a>`
    : emph(p.t))).join('');
}

/** Markdown-lite note text -> safe HTML for a rich note card. */
export function noteTextToHtml(text) {
  const UL = /^\s*[-*]\s+/;
  const OL = /^\s*\d+[.)]\s+/;
  const kind = (l) => (UL.test(l) ? 'ul' : OL.test(l) ? 'ol' : 'p');
  const blocks = String(text || '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/);
  const out = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
    // Group consecutive lines of the same kind: text lines become one
    // paragraph (joined with <br>), bullet/number lines become a list.
    let i = 0;
    while (i < lines.length) {
      const k = kind(lines[i]);
      const run = [];
      while (i < lines.length && kind(lines[i]) === k) run.push(lines[i++]);
      if (k === 'p') out.push(`<p>${run.map(inline).join('<br>')}</p>`);
      else {
        const strip = k === 'ul' ? UL : OL;
        out.push(`<${k}>${run.map((l) => `<li>${inline(l.replace(strip, ''))}</li>`).join('')}</${k}>`);
      }
    }
  }
  return out.join('') || '<p></p>';
}

/** Planner item id for an inbox note (stable across snapshots). */
export const inboxItemId = (noteId) => `inbox-${String(noteId).replace(/[^\w-]/g, '').slice(0, 64)}`;

/** True for an inbox entry asking the planner to delete a note. */
export const isDeleteOp = (n) => n?.op === 'delete';

/**
 * Place inbox notes that haven't been applied yet, and mark delete
 * requests as handled (the deletion itself is a separate, undoable step —
 * see planInboxDeletes). Mutates and returns stats; safe to call
 * repeatedly with the same inbox.
 * @returns {{ added: number, dates: string[], skipped: number }}
 */
export function applyPlannerInbox(s, inbox, teachingDays = []) {
  const stats = { added: 0, dates: [], skipped: 0 };
  const notes = Array.isArray(inbox?.notes) ? inbox.notes : [];
  if (!s || notes.length === 0) return stats;
  s.items = s.items || {}; s.schedule = s.schedule || {};
  s.extraDays = s.extraDays || [];
  const applied = new Set(s.inboxApplied || []);
  const teaching = new Set(teachingDays);

  for (const n of notes) {
    if (!n || typeof n.id !== 'string' || !n.id) { stats.skipped++; continue; }
    if (applied.has(n.id)) continue;
    if (isDeleteOp(n)) { applied.add(n.id); continue; }
    if (n.op && n.op !== 'add') { stats.skipped++; continue; } // from a newer toolkit
    if (!DATE_RE.test(n.date || '') || typeof n.text !== 'string' || !n.text.trim()) { stats.skipped++; continue; }
    const id = inboxItemId(n.id);
    s.items[id] = { id, type: 'rich', html: noteTextToHtml(n.text) };
    if (!teaching.has(n.date) && !s.extraDays.includes(n.date)) s.extraDays.push(n.date);
    const day = (s.schedule[n.date] = (s.schedule[n.date] || []).filter((x) => x !== id));
    if (n.position === 'start') day.unshift(id); else day.push(id);
    applied.add(n.id);
    stats.added++;
    if (!stats.dates.includes(n.date)) stats.dates.push(n.date);
  }
  s.inboxApplied = [...applied];
  return stats;
}

/**
 * Work out which delete requests to carry out. A request names the
 * planner item (`item_id`) and the note's HTML as Claude saw it in the
 * published schedule (`expect_html`). Only notes are deleted, never
 * assignments, and a note edited since then is left alone so Claude
 * can't throw away edits it hasn't seen.
 *
 * @param alreadyApplied ids handled on an earlier refresh (skipped)
 * @returns {{ remove: string[], edited: string[], notNote: string[], missing: number }}
 */
export function planInboxDeletes(s, inbox, alreadyApplied = new Set()) {
  const plan = { remove: [], edited: [], notNote: [], missing: 0 };
  for (const n of (Array.isArray(inbox?.notes) ? inbox.notes : [])) {
    if (!isDeleteOp(n) || typeof n.id !== 'string' || alreadyApplied.has(n.id)) continue;
    const it = s?.items?.[n.item_id];
    if (!it) { plan.missing++; continue; }
    if (it.type !== 'rich') { plan.notNote.push(n.item_id); continue; }
    if (typeof n.expect_html !== 'string' || it.html !== n.expect_html) { plan.edited.push(n.item_id); continue; }
    if (!plan.remove.includes(n.item_id)) plan.remove.push(n.item_id);
  }
  return plan;
}

/** Remove note items (rich only) from items, schedule and unscheduled. */
export function removeNotes(s, ids) {
  let n = 0;
  for (const id of ids) {
    if (s.items?.[id]?.type !== 'rich') continue;
    delete s.items[id];
    s.unscheduled = (s.unscheduled || []).filter((x) => x !== id);
    for (const d of Object.keys(s.schedule || {})) {
      s.schedule[d] = s.schedule[d].filter((x) => x !== id);
      if (s.schedule[d].length === 0) delete s.schedule[d];
    }
    n++;
  }
  return n;
}
