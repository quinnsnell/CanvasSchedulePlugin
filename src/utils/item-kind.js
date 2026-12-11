/**
 * Classify a planner item for the semester calendar's color coding.
 *
 * Canvas has no "test" type, so a test is recognised by name: the item's
 * title or its assignment group's name mentions an exam, midterm, final
 * or test. A test wins over quiz (exams are often built as quizzes).
 */

const TEST_RE = /\b(exams?|midterms?|finals?|tests?)\b/i;

/** Returns 'test' | 'quiz' | 'assign', or null for non-assignment items. */
export function itemKind(item, assignmentGroups = {}) {
  if (!item || item.type !== 'assign') return null;
  const groupName = item.groupId != null ? assignmentGroups[item.groupId]?.name : '';
  if (TEST_RE.test(item.title || '') || TEST_RE.test(groupName || '')) return 'test';
  if (item.isQuiz) return 'quiz';
  return 'assign';
}
