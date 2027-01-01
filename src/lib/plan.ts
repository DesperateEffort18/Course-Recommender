import { checkPrereqs } from './prereq';
import { usualOrder } from './sequence';
import type { Choice, Course, Program } from './types';

export interface Semester {
  /** e.g. 'Fall 2027' */
  name: string;
  courses: string[];
}

export interface PlanWarning {
  semester: string;
  code?: string;
  kind: 'prereq' | 'order' | 'season' | 'credits';
  text: string;
}

export function nextSemesters(from: Date, count: number): string[] {
  // Spring classes start at the end of January and fall classes in early September, so both
  // can still be planned in the month before.
  const month = from.getMonth();
  let year = from.getFullYear() + (month > 7 ? 1 : 0);
  let fall = month > 0 && month < 8;
  return Array.from({ length: count }, () => {
    const name = `${fall ? 'Fall' : 'Spring'} ${year}`;
    if (fall) year++;
    fall = !fall;
    return name;
  });
}

/** The semester that's running, or the next one during a break. Anything earlier is over. */
export const currentSemester = (from: Date): string =>
  from.getMonth() > 7 ? `Fall ${from.getFullYear()}` : from.getMonth() > 4 ? nextSemesters(from, 1)[0] : `Spring ${from.getFullYear()}`;

/** A full-time load. Fewer credits than this can affect aid and housing. */
export const FULL_TIME = 12;
export const DEGREE_CREDITS = 120;

/** Credits each semester still has for courses the student picks freely, up to what the degree needs. */
export function electiveRoom(plan: Semester[], taken: string[], byCode: Map<string, Course>, maxCredits: number): Map<string, number> {
  const loads = plan.map((s) => creditRange(s.courses, byCode)[0]);
  const planned = loads.reduce((a, b) => a + b, 0);
  let left = DEGREE_CREDITS - creditRange(taken, byCode)[0] - planned;
  const usual = Math.min(maxCredits, Math.max(15, Math.ceil((planned + Math.max(0, left)) / Math.max(1, plan.length))));
  return new Map(plan.flatMap((s, i) => {
    const room = Math.min(usual - loads[i], left);
    if (room < 3) return [];
    left -= room;
    return [[s.name, room] as const];
  }));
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
export function checkPlan(plan: Semester[], taken: string[], byCode: Map<string, Course>, maxCredits = 18): PlanWarning[] {
  const warnings: PlanWarning[] = [];
  const at = new Map(plan.flatMap((s, i) => s.courses.map((c) => [c, i] as const)));
  const early = new Map<string, string>();
  for (const [first, then] of usualOrder([...at.keys()], byCode))
    if (at.get(first)! >= at.get(then)!) early.set(then, first);
  const before = new Set(taken);
  for (const { name, courses } of plan) {
    for (const code of courses) {
      const course = byCode.get(code);
      if (!course) continue;
      const status = checkPrereqs(course, before);
      if (status.kind === 'missing') {
        const need = status.groups.map((g) => g.slice(0, 3).join(' or ') + (g.length > 3 ? ' or another option' : ''));
        warnings.push({ semester: name, code, kind: 'prereq', text: `needs ${need.join(', and ')} first` });
      }
      // A listed prerequisite says more than the usual order does.
      if (status.kind === 'unknown' && early.has(code))
        warnings.push({ semester: name, code, kind: 'order', text: `usually comes after ${early.get(code)}` });
      if (course.terms?.length && !course.terms.includes(seasonOf(name)))
        warnings.push({ semester: name, code, kind: 'season', text: `is usually offered in ${course.terms.join(' and ')}` });
    }
    const credits = creditRange(courses, byCode)[0];
    if (credits > maxCredits) warnings.push({ semester: name, kind: 'credits', text: `is ${credits} credits, over your limit of ${maxCredits}` });
    courses.forEach((c) => before.add(c));
  }
  return warnings;
}

/** Put a course in a semester, taking it out of wherever it was. */
export const moveCourse = (plan: Semester[], code: string, to: string): Semester[] =>
  plan.map((s) => {
    if (s.name === to && s.courses.includes(code)) return s;
    const rest = s.courses.filter((c) => c !== code);
    return { ...s, courses: s.name === to ? [...rest, code] : rest };
  });

/** Problems that moving a course would cause, for it and for any course that depends on it. */
export function previewMove(
  plan: Semester[], taken: string[], byCode: Map<string, Course>, maxCredits: number, code: string, to: string,
): PlanWarning[] {
  const key = (w: PlanWarning) => `${w.semester}|${w.code}|${w.text}`;
  const now = new Set(checkPlan(plan, taken, byCode, maxCredits).map(key));
  return checkPlan(moveCourse(plan, code, to), taken.filter((c) => c !== code), byCode, maxCredits).filter((w) => !now.has(key(w)));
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
