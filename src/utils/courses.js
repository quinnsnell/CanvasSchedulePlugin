/**
 * Course-list helpers for the course pickers.
 *
 * Canvas returns each course with its own optional start/end dates and its
 * enrollment term (requested via include[]=term). Courses copied semester
 * to semester often share a name, so the pickers group courses by term,
 * newest first, and label each option with its term.
 */

/** Trim a Canvas course record to what the planner keeps. */
export function courseFromCanvas(c) {
  const term = c.term || {};
  // Canvas puts courses with no real term in "Default Term"; that name
  // says nothing, so drop it and fall back to the course's dates.
  const termName = term.name && !/^default term$/i.test(term.name) ? term.name : null;
  return {
    id: c.id,
    name: c.name,
    startAt: c.start_at || term.start_at || null,
    endAt: c.end_at || term.end_at || null,
    termName,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Picker label for a course's term: its Canvas term name, else its start month. */
export function courseTermLabel(c) {
  if (c?.termName) return c.termName;
  if (c?.startAt) {
    const [y, m] = c.startAt.slice(0, 7).split('-').map(Number);
    if (y && m) return `Starts ${MONTHS[m - 1]} ${y}`;
  }
  return 'No term dates';
}

/**
 * Group courses by term label. Groups are ordered newest first by their
 * latest course start date, with undated groups last; courses inside a
 * group are sorted by name.
 * @returns {{ label: string, courses: object[] }[]}
 */
export function groupCoursesByTerm(courses = []) {
  const groups = new Map();
  for (const c of courses) {
    const label = courseTermLabel(c);
    if (!groups.has(label)) groups.set(label, { label, courses: [], latest: '' });
    const g = groups.get(label);
    g.courses.push(c);
    if (c.startAt && c.startAt > g.latest) g.latest = c.startAt;
  }
  return [...groups.values()]
    .sort((a, b) => (b.latest || '').localeCompare(a.latest || '') || a.label.localeCompare(b.label))
    .map(({ label, courses: cs }) => ({
      label,
      courses: cs.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    }));
}
