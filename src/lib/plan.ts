import { checkPrereqs } from './prereq';
import type { Course } from './types';

export interface Semester {
  /** e.g. 'Fall 2027' */
  name: string;
  courses: string[];
}

export interface PlanWarning {
  semester: string;
  code?: string;
  text: string;
}

export function nextSemesters(from: Date, count: number): string[] {
  // January to July is spring, so the next one to plan is fall.
  let year = from.getFullYear();
  let fall = from.getMonth() < 7;
  if (!fall) year++;
  return Array.from({ length: count }, () => {
    const name = `${fall ? 'Fall' : 'Spring'} ${year}`;
    if (fall) year++;
    fall = !fall;
    return name;
  });
}

export const seasonOf = (semester: string) => semester.split(' ')[0];

export function creditRange(codes: string[], byCode: Map<string, Course>): [number, number] {
  return codes.reduce<[number, number]>(
    ([lo, hi], code) => {
      const c = byCode.get(code)?.credits ?? [0, 0];
      return [lo + c[0], hi + c[1]];
    },
    [0, 0],
  );
}

export const showCredits = ([lo, hi]: [number, number]) => (lo === hi ? `${lo}` : `${lo}\u2013${hi}`);

/** Problems worth checking before registering. Only reports what the data can support. */
export function checkPlan(plan: Semester[], taken: string[], byCode: Map<string, Course>): PlanWarning[] {
  const warnings: PlanWarning[] = [];
  const before = new Set(taken);
  for (const { name, courses } of plan) {
    for (const code of courses) {
      const course = byCode.get(code);
      if (!course) continue;
      const status = checkPrereqs(course, before);
      if (status.kind === 'missing') {
        const need = status.groups.map((g) => g.slice(0, 3).join(' or ') + (g.length > 3 ? ' or another option' : ''));
        warnings.push({ semester: name, code, text: `needs ${need.join(', and ')} first` });
      }
      if (course.terms?.length && !course.terms.includes(seasonOf(name)))
        warnings.push({ semester: name, code, text: `is usually offered in ${course.terms.join(' and ')}` });
    }
    if (creditRange(courses, byCode)[0] > 18) warnings.push({ semester: name, text: 'is over 18 credits' });
    courses.forEach((c) => before.add(c));
  }
  return warnings;
}

/** Plans are shared in the URL fragment, which is never sent to a server. */
export function encodePlan(plan: Semester[], taken: string[], program: string): string {
  return btoa(encodeURIComponent(JSON.stringify([plan.map((s) => [s.name, s.courses]), taken, program])));
}

export function decodePlan(text: string, known: Map<string, Course>) {
  try {
    const [plan, taken, program] = JSON.parse(decodeURIComponent(atob(text)));
    const valid = (codes: unknown): string[] =>
      Array.isArray(codes) ? codes.filter((c): c is string => typeof c === 'string' && known.has(c)) : [];
    return {
      plan: (plan as [string, unknown][])
        .filter(([name]) => /^(Fall|Spring|Summer|Winter) \d{4}$/.test(name))
        .map(([name, codes]) => ({ name, courses: valid(codes) })),
      taken: valid(taken),
      program: typeof program === 'string' ? program : '',
    };
  } catch {
    return null;
  }
}
