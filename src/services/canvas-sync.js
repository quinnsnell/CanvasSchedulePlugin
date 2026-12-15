/**
 * Canvas sync service: handlers for connecting to Canvas, switching
 * courses, and pulling assignments + assignment groups into planner
 * state.
 *
 * Exported via `createCanvasSync(deps)` factory so the handlers can
 * close over dependencies (state ref, updateState, showToast, etc.)
 * without leaking React hook calls into the service module.
 *
 * `assignmentIsQuiz` is exported as a pure helper for the rest of the
 * app — quiz detection is needed in places outside the sync flow too
 * (e.g., the course-clone import).
 */

import { CanvasAPI } from '../canvas-api.js';
import { uid } from '../utils/uid.js';
import { localDateStr, localTimeStr, generateClassDays } from '../utils/dates.js';
import { Store } from '../utils/store.js';
import { courseFromCanvas } from '../utils/courses.js';
import { normalizeCanvasUrl, friendlyCanvasError } from '../utils/canvas-connect.js';
import { GROUP_COLORS } from '../theme.js';
import { applyPlannerInbox, planInboxDeletes, removeNotes } from '../utils/planner-inbox.js';
import { debugWarn } from '../utils/debug.js';

/**
 * Detect whether a Canvas assignment record is actually a quiz. Canvas
 * stores both engines as assignments under the hood:
 *   - New Quiz: `is_quiz_lti_assignment: true`
 *   - Classic Quiz: `quiz_id` set
 */
export const assignmentIsQuiz = (a) =>
  Boolean(a?.is_quiz_lti_assignment || a?.quiz_id);

/**
 * Pull the local time portion of a Canvas due_at and return it as
 * `HH:MM`. Returns `null` when the assignment has no due_at at all.
 */
function dueTimeFromCanvas(due_at) {
  return due_at ? localTimeStr(due_at) : null;
}

/**
 * Pull the title/start/end dates from a Canvas course object into
 * planner setup. Only fills fields the user hasn't set yet — won't
 * clobber dates the instructor entered manually.
 */
export function applyCourseInfo(state, course) {
  if (course?.startAt && !state.setup.startDate) state.setup.startDate = course.startAt.slice(0, 10);
  if (course?.endAt && !state.setup.endDate) state.setup.endDate = course.endAt.slice(0, 10);
  if (course?.name) state.setup.courseTitle = course.name;
}

/**
 * Merge fresh Canvas data into a planner state without touching anything
 * the instructor owns (notes, holidays, module placement, setup). Pure
 * apart from mutating and returning `s`, so it can also be applied to
 * undo/redo snapshots.
 *
 *  - assignments: update title/points/url/quiz/time/published/group;
 *    relocate when Canvas's due date differs; add new ones (stable id
 *    `cv-<canvasId>` so every snapshot agrees); remove ones deleted in
 *    Canvas.
 *  - assignment groups and the sidebar module list are replaced; placed
 *    Canvas-linked module headers take Canvas's current names.
 *
 * @returns {{ added, updated, moved, removed }}
 */
export function mergeCanvasData(s, { assignments, groups, modules }) {
  const stats = { added: 0, updated: 0, moved: 0, removed: 0 };
  if (!s) return stats;
  s.items = s.items || {}; s.schedule = s.schedule || {};
  s.extraDays = s.extraDays || []; s.unscheduled = s.unscheduled || [];

  if (groups) {
    const map = {};
    groups.forEach((g, i) => { map[g.id] = { id: g.id, name: g.name, color: GROUP_COLORS[i % GROUP_COLORS.length] }; });
    s.canvas.assignmentGroups = map;
  }
  if (modules) {
    const list = modules.slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((m) => ({ id: m.id, name: m.name }));
    s.canvas.modules = list;
    const byId = Object.fromEntries(list.map((m) => [m.id, m.name]));
    Object.keys(s.modules || {}).forEach((date) => {
      const v = s.modules[date];
      if (v && typeof v === 'object' && v.canvasModuleId && byId[v.canvasModuleId]) {
        s.modules[date] = { ...v, title: byId[v.canvasModuleId] };
      }
    });
  }
  if (!assignments) return stats;

  const unplace = (id) => {
    s.unscheduled = s.unscheduled.filter((x) => x !== id);
    Object.keys(s.schedule).forEach((d) => {
      s.schedule[d] = s.schedule[d].filter((x) => x !== id);
      if (s.schedule[d].length === 0) delete s.schedule[d];
    });
  };
  const place = (id, due) => {
    if (due) {
      const teaching = new Set(generateClassDays(s.setup.startDate, s.setup.endDate, s.setup.classDays));
      if (!teaching.has(due) && !s.extraDays.includes(due)) s.extraDays.push(due);
      s.schedule[due] = s.schedule[due] || [];
      if (!s.schedule[due].includes(id)) s.schedule[due].push(id);
    } else if (!s.unscheduled.includes(id)) {
      s.unscheduled.push(id);
    }
  };

  const byCanvasId = new Map();
  Object.values(s.items).forEach((it) => { if (it.type === 'assign' && it.canvasId) byCanvasId.set(it.canvasId, it); });
  const seen = new Set();

  assignments.forEach((a) => {
    seen.add(a.id);
    const fields = {
      title: a.name, points: a.points_possible || 0, htmlUrl: a.html_url,
      isQuiz: assignmentIsQuiz(a), dueTime: dueTimeFromCanvas(a.due_at),
      published: !!a.published,
    };
    const due = a.due_at ? localDateStr(a.due_at) : null;
    const existing = byCanvasId.get(a.id);
    if (existing) {
      Object.assign(existing, fields);
      if (a.assignment_group_id) existing.groupId = a.assignment_group_id;
      if (due && due !== existing.dueDate) {
        unplace(existing.id);
        existing.dueDate = due;
        place(existing.id, due);
        stats.moved++;
      }
      stats.updated++;
      return;
    }
    const id = `cv-${a.id}`;
    s.items[id] = { id, type: 'assign', canvasId: a.id, ...fields, dueDate: due, groupId: a.assignment_group_id || null };
    place(id, due);
    stats.added++;
  });

  for (const [canvasId, it] of byCanvasId) {
    if (seen.has(canvasId)) continue;
    unplace(it.id);
    delete s.items[it.id];
    stats.removed++;
  }
  return stats;
}

/**
 * Build the four canvas-sync handlers bound to the given dependencies.
 *
 * @param {object} deps
 * @param {React.MutableRefObject} deps.stateRef - latest state via .current
 * @param {(fn, skipUndo?: boolean) => void} deps.updateState
 * @param {(state) => void} deps.setState - setter from useUndoableState
 * @param {(msg, kind?) => void} deps.showToast
 * @param {(b: boolean) => void} deps.setRefreshing
 * @param {() => object} deps.freshState - factory for an empty state shape
 */
export function createCanvasSync({ stateRef, updateState, setState, showToast, setRefreshing, freshState, rebaseHistory }) {

  /** Authenticate against Canvas, list teacher courses, populate state.canvas. */
  const connectCanvas = async (rawBaseUrl, token) => {
    // Accept a pasted course page or a bare host; keep only the site.
    const { baseUrl } = normalizeCanvasUrl(rawBaseUrl);
    if (!baseUrl) return { ok: false, error: 'Enter your Canvas address, such as https://yourschool.instructure.com.' };
    if (!token) return { ok: false, error: 'Paste your Canvas access token.' };
    try {
      const courses = await CanvasAPI.listCourses(baseUrl, token);
      updateState((s) => {
        s.canvas.baseUrl = baseUrl;
        s.canvas.token = token;
        s.canvas.connected = true;
        s.canvas.courses = courses.map(courseFromCanvas);
        if (s.canvas.courseId) {
          const course = s.canvas.courses.find((c) => String(c.id) === String(s.canvas.courseId));
          applyCourseInfo(s, course);
        }
        return s;
      });
      showToast(`Connected — ${courses.length} courses found`);
      return { ok: true, count: courses.length, courseIds: courses.map((c) => String(c.id)) };
    } catch (e) {
      const friendly = friendlyCanvasError(e.message);
      showToast(`Could not connect: ${friendly}`, 'err');
      return { ok: false, error: friendly };
    }
  };

  /**
   * Switch to a different Canvas course. Saves the current planner state
   * to its per-course slot, loads the new course's saved state if any,
   * otherwise initializes from freshState + applyCourseInfo.
   */
  const switchCourse = async (newCourseId) => {
    const current = stateRef.current;
    if (current) Store.save(current);
    const saved = await Store.load(newCourseId);
    // Connection details carry over; course-specific Canvas data (module
    // list, assignment groups) must come from the new course, not the old.
    const canvas = { ...current.canvas, courseId: newCourseId, modules: [], assignmentGroups: {} };
    const course = canvas.courses.find((c) => String(c.id) === String(newCourseId));
    if (saved) {
      saved.canvas = {
        ...canvas,
        modules: saved.canvas?.modules || [],
        assignmentGroups: saved.canvas?.assignmentGroups || {},
      };
      // Keep the instructor's saved dates/days, but take the title from
      // Canvas and fill any dates the saved plan is missing.
      applyCourseInfo(saved, course);
      setState(saved);
    } else {
      const fresh = freshState();
      fresh.canvas = canvas;
      applyCourseInfo(fresh, course);
      setState(fresh);
    }
  };

  /**
   * Light sync — fetch assignments and merge any new ones into planner
   * state. Triggered by the window-focus listener after the user comes
   * back from Canvas (e.g., having just created an assignment there).
   *
   * Matches Canvas-side new assignments to local pendingCreations by date
   * (or by FIFO when the new assignment has no due_at), pushes the
   * pending date back to Canvas in that case.
   */
  const syncFromCanvas = async () => {
    const s0 = stateRef.current;
    if (!s0?.canvas?.connected || !s0.canvas.courseId) return;
    let list;
    try {
      list = await CanvasAPI.listAssignments(s0.canvas.baseUrl, s0.canvas.token, s0.canvas.courseId);
    } catch { return; }

    const pending = [...(s0.pendingCreations || [])].sort((a, b) => a.time - b.time);
    const claimedPending = new Set();
    const patchPromises = [];

    updateState((s) => {
      let added = 0;
      const teachingNow = new Set(generateClassDays(s.setup.startDate, s.setup.endDate, s.setup.classDays));
      list.forEach((a) => {
        const existing = Object.values(s.items).find((it) => it.type === 'assign' && it.canvasId === a.id);
        if (existing) {
          existing.title = a.name;
          existing.points = a.points_possible || 0;
          existing.htmlUrl = a.html_url;
          existing.isQuiz = assignmentIsQuiz(a);
          existing.dueTime = dueTimeFromCanvas(a.due_at);
          existing.published = !!a.published;
          if (a.assignment_group_id) existing.groupId = a.assignment_group_id;
          return;
        }
        const id = uid();
        let due = a.due_at ? localDateStr(a.due_at) : null;
        if (!due) {
          const pendingMatch = pending.find((p) => !claimedPending.has(p.id));
          if (pendingMatch) {
            claimedPending.add(pendingMatch.id);
            due = pendingMatch.date;
            patchPromises.push(
              CanvasAPI.setDueDate(s.canvas.baseUrl, s.canvas.token, s.canvas.courseId, a.id,
                new Date(due + 'T23:59:00').toISOString()).catch(() => null)
            );
          }
        } else {
          const match = pending.find((p) => !claimedPending.has(p.id) && p.date === due);
          if (match) claimedPending.add(match.id);
        }
        s.items[id] = { id, type: 'assign', title: a.name, points: a.points_possible || 0, canvasId: a.id, htmlUrl: a.html_url, dueDate: due, dueTime: dueTimeFromCanvas(a.due_at), groupId: a.assignment_group_id || null, isQuiz: assignmentIsQuiz(a), published: !!a.published };
        if (due) {
          if (!teachingNow.has(due) && !s.extraDays.includes(due)) s.extraDays.push(due);
          s.schedule[due] = s.schedule[due] || [];
          s.schedule[due].push(id);
        } else {
          s.unscheduled.push(id);
        }
        added++;
      });
      s.pendingCreations = (s.pendingCreations || []).filter((p) => !claimedPending.has(p.id));
      if (added) showToast(`Added ${added} new assignment${added > 1 ? 's' : ''}`);
      return s;
    });
    await Promise.all(patchPromises);
  };

  /**
   * Full reload — download the published planner schedule (if any),
   * fetch assignments + assignment groups, merge everything in. Items
   * that match an existing canvasId have their fields refreshed and
   * (if the due date changed in Canvas) get relocated.
   *
   * Destructive when the target course has no published schedule:
   * resets items/schedule/extraDays/unscheduled to empty before walking
   * the assignment list. (Works for the "fresh course / first refresh"
   * case; would clobber unsaved local work, hence the warning.)
   */
  const refreshFromCanvas = async () => {
    const s0 = stateRef.current;
    if (!s0?.canvas?.connected || !s0.canvas.courseId) {
      showToast('Pick a course first', 'err');
      return;
    }
    setRefreshing(true);

    let published = null;
    try {
      published = await CanvasAPI.downloadSchedule(s0.canvas.baseUrl, s0.canvas.token, s0.canvas.courseId);
    } catch { /* no published schedule yet */ }

    let list = [];
    let listOk = false;
    let groups = [];
    let canvasModules = [];
    let course = null;
    try {
      [list, groups, canvasModules, course] = await Promise.all([
        CanvasAPI.listAssignments(s0.canvas.baseUrl, s0.canvas.token, s0.canvas.courseId),
        CanvasAPI.listAssignmentGroups(s0.canvas.baseUrl, s0.canvas.token, s0.canvas.courseId).catch(() => []),
        CanvasAPI.listModules(s0.canvas.baseUrl, s0.canvas.token, s0.canvas.courseId).catch(() => []),
        CanvasAPI.getCourse(s0.canvas.baseUrl, s0.canvas.token, s0.canvas.courseId).catch(() => null),
      ]);
      listOk = Array.isArray(list);
    } catch (e) {
      if (!published) { showToast(`Refresh failed: ${e.message}`, 'err'); setRefreshing(false); return; }
    }

    const groupsMap = {};
    (Array.isArray(groups) ? groups : []).forEach((g, i) => {
      groupsMap[g.id] = { id: g.id, name: g.name, color: GROUP_COLORS[i % GROUP_COLORS.length] };
    });

    // Trimmed module list — we only need id + name for the sidebar.
    // Sorted by Canvas's `position` so they show in instructor order.
    const moduleList = (Array.isArray(canvasModules) ? canvasModules : [])
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((m) => ({ id: m.id, name: m.name }));

    updateState((s) => {
      s.canvas.assignmentGroups = groupsMap;
      s.canvas.modules = moduleList;
      // Update existing placed Canvas-sourced module labels in case any
      // got renamed in Canvas since last refresh.
      const byId = Object.fromEntries(moduleList.map((m) => [m.id, m.name]));
      Object.keys(s.modules || {}).forEach((date) => {
        const v = s.modules[date];
        if (v && typeof v === 'object' && v.canvasModuleId && byId[v.canvasModuleId]) {
          s.modules[date] = { ...v, title: byId[v.canvasModuleId] };
        }
      });
      if (published) {
        s.setup = published.setup || s.setup;
        s.items = published.items || {};
        s.schedule = published.schedule || {};
        s.extraDays = published.extraDays || [];
        s.unscheduled = published.unscheduled || [];
        s.holidays = published.holidays || {};
        s.modules = published.modules || {};
        s.publishHistory = published.publishHistory || [];
        // Keep notes already placed from the inbox from coming back.
        s.inboxApplied = [...new Set([...(s.inboxApplied || []), ...(published.inboxApplied || [])])];
      } else {
        s.items = {};
        s.schedule = {};
        s.extraDays = [];
        s.unscheduled = [];
      }
      s.pendingCreations = [];

      // Pull start/end/title from Canvas (course or term). Overrides
      // whatever the published snapshot restored so a refresh is a
      // reliable way to reset dates when Canvas's authoritative range
      // shifts (e.g., after admin adjusts the term).
      if (course) {
        const startAt = course.start_at || course.term?.start_at;
        const endAt = course.end_at || course.term?.end_at;
        if (startAt) s.setup.startDate = startAt.slice(0, 10);
        if (endAt) s.setup.endDate = endAt.slice(0, 10);
        if (course.name) s.setup.courseTitle = course.name;
      }

      const teachingNow = new Set(generateClassDays(s.setup.startDate, s.setup.endDate, s.setup.classDays));
      let added = 0, updated = 0, autoAdded = 0;

      list.forEach((a) => {
        const existing = Object.values(s.items).find((it) => it.type === 'assign' && it.canvasId === a.id);
        if (existing) {
          existing.title = a.name;
          existing.points = a.points_possible || 0;
          existing.htmlUrl = a.html_url;
          existing.isQuiz = assignmentIsQuiz(a);
          existing.dueTime = dueTimeFromCanvas(a.due_at);
          existing.published = !!a.published;
          if (a.assignment_group_id) existing.groupId = a.assignment_group_id;
          const newDue = a.due_at ? localDateStr(a.due_at) : null;
          if (newDue && newDue !== existing.dueDate) {
            if (existing.dueDate && s.schedule[existing.dueDate]) {
              s.schedule[existing.dueDate] = s.schedule[existing.dueDate].filter((x) => x !== existing.id);
              if (s.schedule[existing.dueDate].length === 0) delete s.schedule[existing.dueDate];
            }
            existing.dueDate = newDue;
            if (!teachingNow.has(newDue) && !s.extraDays.includes(newDue)) { s.extraDays.push(newDue); autoAdded++; }
            s.schedule[newDue] = s.schedule[newDue] || [];
            if (!s.schedule[newDue].includes(existing.id)) s.schedule[newDue].push(existing.id);
          }
          updated++;
          return;
        }
        const id = uid();
        const due = a.due_at ? localDateStr(a.due_at) : null;
        s.items[id] = { id, type: 'assign', title: a.name, points: a.points_possible || 0, canvasId: a.id, htmlUrl: a.html_url, dueDate: due, dueTime: dueTimeFromCanvas(a.due_at), groupId: a.assignment_group_id || null, isQuiz: assignmentIsQuiz(a), published: !!a.published };
        if (due) {
          if (!teachingNow.has(due) && !s.extraDays.includes(due)) { s.extraDays.push(due); autoAdded++; }
          s.schedule[due] = s.schedule[due] || [];
          s.schedule[due].push(id);
        } else {
          s.unscheduled.push(id);
        }
        added++;
      });

      // Drop assignments deleted in Canvas (e.g. by another tool) — the
      // published snapshot still lists them. Only when the list fetch
      // succeeded, so a failed request can't wipe the schedule.
      let removed = 0;
      if (listOk) {
        const live = new Set(list.map((a) => a.id));
        Object.values(s.items).forEach((it) => {
          if (it.type !== 'assign' || !it.canvasId || live.has(it.canvasId)) return;
          s.unscheduled = (s.unscheduled || []).filter((x) => x !== it.id);
          Object.keys(s.schedule).forEach((d) => {
            s.schedule[d] = s.schedule[d].filter((x) => x !== it.id);
            if (s.schedule[d].length === 0) delete s.schedule[d];
          });
          delete s.items[it.id];
          removed++;
        });
      }

      const parts = [];
      if (published) parts.push('loaded schedule');
      if (added) parts.push(`${added} new`);
      if (updated) parts.push(`${updated} updated`);
      if (removed) parts.push(`${removed} removed (deleted in Canvas)`);
      if (autoAdded) parts.push(`+${autoAdded} dates`);
      s.loadedAt = new Date().toISOString();
      showToast(parts.length ? `Refreshed: ${parts.join(', ')}` : 'No changes');
      return s;
    });
    setRefreshing(false);
  };

  /**
   * Non-destructive pull (toolbar Refresh button): bring in changes made
   * directly in Canvas — or by other tools — without reloading the
   * published snapshot, so unpublished planner work is kept. The same
   * merge is applied to undo/redo history so a later undo doesn't push
   * stale Canvas values back.
   */
  const pullFromCanvas = async () => {
    const s0 = stateRef.current;
    if (!s0?.canvas?.connected || !s0.canvas.courseId) {
      showToast('Connect Canvas and pick a course first', 'err');
      return;
    }
    const { baseUrl, token, courseId } = s0.canvas;
    setRefreshing(true);
    let data;
    try {
      const [assignments, groups, modules, inbox] = await Promise.all([
        CanvasAPI.listAssignments(baseUrl, token, courseId),
        CanvasAPI.listAssignmentGroups(baseUrl, token, courseId).catch(() => null),
        CanvasAPI.listModules(baseUrl, token, courseId).catch(() => null),
        CanvasAPI.downloadInbox(baseUrl, token, courseId).catch(() => null),
      ]);
      data = {
        assignments: Array.isArray(assignments) ? assignments : null,
        groups: Array.isArray(groups) ? groups : null,
        modules: Array.isArray(modules) ? modules : null,
        inbox,
      };
    } catch (e) {
      showToast(`Refresh failed: ${e.message}`, 'err');
      setRefreshing(false);
      return;
    }
    if (stateRef.current?.canvas?.courseId !== courseId) { setRefreshing(false); return; } // switched mid-fetch

    // Count changes against the current state now (the updater below runs
    // later, inside React's state queue) so the toast is accurate.
    // Inbox notes (queued by Claude via the course toolkit) are applied
    // the same way, history included, so undo doesn't drop them and they
    // don't get re-added on the next refresh.
    const apply = (st) => {
      const m = mergeCanvasData(st, data);
      const teaching = generateClassDays(st.setup?.startDate, st.setup?.endDate, st.setup?.classDays || []);
      const n = applyPlannerInbox(st, data.inbox, teaching);
      return { ...m, notes: n.added };
    };
    const appliedBefore = new Set(stateRef.current?.inboxApplied || []);
    const preview = structuredClone(stateRef.current);
    const stats = apply(preview);
    // Delete requests: plan against the state after this refresh's adds
    // (so "add then delete" in one batch works).
    const del = planInboxDeletes(preview, data.inbox, appliedBefore);
    updateState((s) => {
      apply(s);
      s.loadedAt = new Date().toISOString();
      return s;
    }, true);
    rebaseHistory?.((snap) => {
      if (String(snap?.canvas?.courseId) === String(courseId)) apply(snap);
      return snap;
    });
    // The deletions are their own undo step, so one Undo restores notes
    // Claude removed. Their request ids are already in inboxApplied (set
    // above, outside undo), so an Undo doesn't make them run again.
    if (del.remove.length) {
      updateState((s) => { removeNotes(s, del.remove); return s; });
    }
    // Clean the inbox now that its notes are in the planner. Failure is
    // harmless: inboxApplied keeps them from being added twice.
    const processed = (data.inbox?.notes || []).map((n) => n?.id).filter((id) => typeof id === 'string');
    if (processed.length) {
      CanvasAPI.pruneInbox(baseUrl, token, courseId, processed)
        .catch((e) => debugWarn('[inbox] cleanup failed:', e.message));
    }
    setRefreshing(false);
    const parts = [];
    if (stats.added) parts.push(`${stats.added} new`);
    if (stats.moved) parts.push(`${stats.moved} moved`);
    if (stats.removed) parts.push(`${stats.removed} removed`);
    if (stats.notes) parts.push(`${stats.notes} note${stats.notes === 1 ? '' : 's'} added`);
    if (del.remove.length) parts.push(`${del.remove.length} note${del.remove.length === 1 ? '' : 's'} deleted (Undo restores)`);
    const ed = del.edited.length; const nn = del.notNote.length;
    const skipped = (n, why) => `${n === 1 ? 'a delete' : `${n} deletes`} skipped (${why})`;
    if (ed) parts.push(skipped(ed, 'note edited since your last Publish'));
    if (nn) parts.push(skipped(nn, 'not a note'));
    showToast(parts.length ? `Refreshed from Canvas: ${parts.join(', ')}` : 'Refreshed from Canvas — up to date', ed + nn ? 'err' : undefined);
  };

  return { connectCanvas, switchCourse, syncFromCanvas, refreshFromCanvas, pullFromCanvas };
}
