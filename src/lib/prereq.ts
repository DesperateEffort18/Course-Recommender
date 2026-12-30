import type { Course } from './types';

export type PrereqStatus =
  | { kind: 'unknown' }
  | { kind: 'text' }
  | { kind: 'met' }
  | { kind: 'missing'; groups: string[][] };

/** H-suffixed honors versions satisfy the same prerequisite as the regular course. */
const plain = (code: string) => code.replace(/(\d{3})H$/, '$1');

/**
 * Compare a course's prerequisites with the courses someone has taken.
 * 'unknown' means the source lists none, which is not the same as having none.
 */
export function checkPrereqs(course: Course, taken: Iterable<string>): PrereqStatus {
  if (!course.prereq) return { kind: 'unknown' };
  if (!course.prereqGroups?.length) return { kind: 'text' };
  const have = new Set([...taken].map(plain));
  const missing = course.prereqGroups.filter((group) => !group.some((code) => have.has(plain(code))));
  return missing.length ? { kind: 'missing', groups: missing } : { kind: 'met' };
}
