import { plain, type Course } from './types';

export type PrereqStatus =
  | { kind: 'unknown' }
  | { kind: 'text' }
  | { kind: 'met' }
  | { kind: 'missing'; groups: string[][] };

/** A placement test can replace these, so not having the course isn't a problem. */
const placement = (course: Course, group: string[]) =>
  /placement/i.test(course.prereq ?? '') && group.every((c) => c.startsWith('MATH '));

/**
 * Compare a course's prerequisites with the courses someone has taken.
 * 'unknown' means the source lists none, which is not the same as having none.
 */
export function checkPrereqs(course: Course, taken: Iterable<string>): PrereqStatus {
  if (!course.prereq) return { kind: 'unknown' };
  if (!course.prereqGroups?.length) return { kind: 'text' };
  const have = new Set([...taken].map(plain));
  const missing = course.prereqGroups.filter((group) => !group.some((code) => have.has(plain(code))));
  if (!missing.length) return { kind: 'met' };
  const needed = missing.filter((group) => !placement(course, group));
  return needed.length ? { kind: 'missing', groups: needed } : { kind: 'text' };
}
