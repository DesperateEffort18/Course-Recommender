import type { Course } from './types';

export type SortKey = 'code' | 'title' | 'level' | 'credits' | 'offered';

/** When a course runs, as far as the guide says. A listed term is firmer than a usual season. */
export function whenOffered(course: Course): string {
  if (course.offered?.length) return `Listed ${course.offered.at(-1)}`;
  return course.terms?.length ? `Usually ${course.terms.join(', ').toLowerCase()}` : '';
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Courses whose code or title contains every word typed. */
export function filterByText(courses: Course[], text: string): Course[] {
  const words = text.trim().split(/\s+/).map(squash).filter(Boolean);
  const whole = squash(text);
  return words.length ? courses.filter((c) => squash(c.code).includes(whole) || words.every((w) => squash(c.code + c.title).includes(w))) : courses;
}

/** Sort a copy. Ties go by course code, and courses with nothing to sort by go last either way. */
export function sortCourses(courses: Course[], key: SortKey, down = false): Course[] {
  const byCode = (a: Course, b: Course) => a.code.localeCompare(b.code);
  const number = (c: Course) => Number(c.code.match(/\d{3}/)?.[0] ?? 0);
  const blank = (c: Course) => (key === 'title' ? !!c.untitled : key === 'offered' && !whenOffered(c));
  const compare: Record<SortKey, (a: Course, b: Course) => number> = {
    code: byCode,
    title: (a, b) => a.title.localeCompare(b.title),
    level: (a, b) => number(a) - number(b),
    credits: (a, b) => a.credits[0] - b.credits[0] || a.credits[1] - b.credits[1],
    offered: (a, b) => whenOffered(a).localeCompare(whenOffered(b)),
  };
  return [...courses].sort((a, b) => Number(blank(a)) - Number(blank(b)) || (down ? -1 : 1) * compare[key](a, b) || byCode(a, b));
}
