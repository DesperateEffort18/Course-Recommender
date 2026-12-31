import { checkPrereqs } from './prereq';
import type { Choice, Course, Program } from './types';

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

/** Every semester from the first to the last, including both. */
export function semestersBetween(first: string, last: string): string[] {
  const at = (name: string) => Number(name.split(' ')[1]) * 2 + (seasonOf(name) === 'Fall' ? 1 : 0);
  const names: string[] = [];
  for (let i = at(first); i <= at(last) && names.length < 16; i++) names.push(`${i % 2 ? 'Fall' : 'Spring'} ${Math.floor(i / 2)}`);
  return names;
}

const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall'];
export const bySemester = (a: string, b: string) =>
  Number(a.split(' ')[1]) - Number(b.split(' ')[1]) || SEASONS.indexOf(seasonOf(a)) - SEASONS.indexOf(seasonOf(b));

/** Plans are shared in the URL fragment, which is never sent to a server. */
export function encodePlan(plan: Semester[], taken: string[], choices: Choice[]): string {
  return btoa(encodeURIComponent(JSON.stringify([plan.map((s) => [s.name, s.courses]), taken, choices.map((c) => [c.id, c.option])])));
}

/**
 * Turn saved program ids into choices that exist. Older versions kept one id, and gave
 * a page with several majors a single id, so that id can only be kept when it's unambiguous.
 */
export function readChoices(saved: unknown, programs: Map<string, Program>): Choice[] {
  const list = typeof saved === 'string' ? [[saved, 0]] : Array.isArray(saved) ? saved : [];
  const found = new Map<string, Choice>();
  for (const item of list) {
    const [id, option] = Array.isArray(item) ? item : [item?.id, item?.option];
    if (typeof id !== 'string') continue;
    const split = [...programs.keys()].filter((k) => k.startsWith(`${id}-`));
    const program = programs.get(id) ?? (split.length === 1 ? programs.get(split[0]) : undefined);
    if (!program) continue;
    const valid = Number.isInteger(option) && option >= 0 && option < (program.options?.length ?? 1);
    found.set(program.id, { id: program.id, option: valid ? option : 0 });
  }
  return [...found.values()];
}

export function decodePlan(text: string, known: Map<string, Course>, programs: Map<string, Program>) {
  try {
    const [plan, taken, choices] = JSON.parse(decodeURIComponent(atob(text)));
    const valid = (codes: unknown): string[] =>
      Array.isArray(codes) ? codes.filter((c): c is string => typeof c === 'string' && known.has(c)) : [];
    return {
      plan: (plan as [string, unknown][])
        .filter(([name]) => /^(Fall|Spring|Summer|Winter) \d{4}$/.test(name))
        .map(([name, codes]) => ({ name, courses: valid(codes) })),
      taken: valid(taken),
      choices: readChoices(choices, programs),
    };
  } catch {
    return null;
  }
}

/** Find course codes in pasted text, such as a transcript. Spacing and case don't matter. */
export function findCodes(text: string, known: Map<string, Course>): string[] {
  const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const bySquashed = new Map([...known.keys()].map((c) => [squash(c), c]));
  const found = new Set<string>();
  for (const m of text.matchAll(/([A-Za-z][A-Za-z&-]*(?:[ -][A-Za-z&]+)?)[ \t-]*(\d{3}[A-Za-z]{0,3})\b/g)) {
    const words = m[1].split(/ /);
    const code = [m[1], words.at(-1)!].map((subject) => bySquashed.get(squash(subject + m[2]))).find(Boolean);
    if (code) found.add(code);
  }
  return [...found];
}
