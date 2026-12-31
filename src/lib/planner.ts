import { seasonOf, type Semester } from './plan';
import { checkPrereqs } from './prereq';
import {
  accepts, IN_MAJOR, isOpen, isSpecial, matchAll, matchGenEd, SHARED_POOL, STANDS_IN, type ProgramStatus, type Row,
} from './requirements';
import { CLEAR_MATCH } from './search';
import { levelOf, numberOf, plain, subjectOf, type Choice, type Course, type Program } from './types';

export interface PlanInput {
  courses: Course[];
  programs: Map<string, Program>;
  choices: Choice[];
  taken: string[];
  /** The semesters to fill. Courses already in them stay where they are. */
  semesters: Semester[];
  /** Most credits to put in one semester. */
  maxCredits: number;
  /** How well each course fits the student's interests, from CourseSearch.interestScores. */
  interest: Map<string, number>;
  /** Courses the student removed. They come back only when a requirement names them. */
  avoid?: Set<string>;
}

export interface PlanResult {
  semesters: Semester[];
  /** Courses the plan needs that didn't fit before the last semester. */
  leftOver: string[];
  /** Requirements no suggested course could meet. */
  unfilled: Row[];
  /** Credits still needed to reach 120, left for the student to choose. */
  freeCredits: number;
}

const DEGREE_CREDITS = 120;
const SEMESTERS_IN_DEGREE = 8;

/** Order that the guide implies but doesn't state as a prerequisite: [first, then]. */
const USUAL_ORDER: [string, string][] = [
  ['MATH 104', 'MATH 127'], ['MATH 104', 'MATH 131'], ['MATH 127', 'MATH 128'], ['MATH 131', 'MATH 132'], ['MATH 132', 'MATH 233'],
  ['MATH 132', 'MATH 235'], ['MATH 233', 'MATH 331'], ['MATH 132', 'STATISTC 315'], ['PHYSICS 151', 'PHYSICS 152'],
  ['MATH 131', 'PHYSICS 151'], ['PHYSICS 131', 'PHYSICS 132'], ['PHYSICS 181', 'PHYSICS 182'], ['CHEM 111', 'CHEM 112'],
  ['CHEM 112', 'CHEM 261'], ['CHEM 112', 'CHEM 250'], ['CHEM 261', 'CHEM 262'], ['CHEM 261', 'CHEM 269'], ['CHEM 262', 'BIOCHEM 320'],
  ['BIOLOGY 151', 'BIOLOGY 152'], ['BIOLOGY 152', 'BIOLOGY 153'], ['BIOLOGY 152', 'BIOLOGY 285'], ['ECON 103', 'ECON 203'],
  ['ECON 104', 'ECON 204'], ['MATH 127', 'ECON 203'], ['MATH 131', 'ECON 203'], ['ACCOUNTG 221', 'ACCOUNTG 222'],
  ['ACCOUNTG 221', 'FINANCE 301'], ['PSYCH 100', 'PSYCH 240'], ['PSYCH 240', 'PSYCH 241'], ['KIN 270', 'KIN 272'],
];
const ROMAN = /\s(I|II|III|IV|1|2|3)$/;
const RANK: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, 1: 1, 2: 2, 3: 3 };

const isCapstone = (c: Course) => /capstone|senior|integrative experience/i.test(c.title) || /49\dI?|49\d[A-Z]I/.test(c.code) || !!c.genEd?.includes('IE');
const creditsOf = (c: Course | undefined) => c?.credits[0] ?? 0;
const titleKey = (c: Course) => c.title.toLowerCase().replace(/\W+/g, ' ').replace(/ ?honors ?/, '').trim();

const inPool = (row: Row) => 'gen' in row.rule && SHARED_POOL.has(row.rule.gen[0]);

/** How good a pick this course is for an open requirement. */
function pickScore(course: Course, row: Row, open: Row[], have: Set<string>, interest: Map<string, number>, home: Set<string>): number {
  // Inside one program a course counts once, except that most Gen Eds can overlap.
  const overlaps = (r: Row) => r.programId !== row.programId || ('gen' in r.rule && !(inPool(r) && inPool(row)));
  const others = open.filter((r) => r !== row && overlaps(r) && accepts(r.rule, course)).length;
  const fit = interest.get(course.code) ?? 0;
  const status = checkPrereqs(course, have);
  const listed = 'of' in row.rule ? row.rule.of!.indexOf(course.code) : -1;
  return (
    (fit > 0.3 ? 1.4 : 0.7) * fit +
    0.45 * Math.min(others, 2) -
    (status.kind === 'missing' ? 0.35 * status.groups.length : 0) -
    (course.untitled ? 1 : 0) -
    (isSpecial(course) ? 1.5 : 0) -
    (/\dH$/.test(course.code) ? 0.5 : 0) -
    // Made for one group of students, such as future teachers.
    (/\bfor (elementary|.* majors)/i.test(course.title) && row.programId === 'gen' ? 0.3 : 0) -
    // Topics numbers change every year, and 500s are graduate-level.
    (/\d9\d[A-Z]*$/.test(course.code) ? 0.15 : 0) -
    (numberOf(course.code) >= 500 ? 0.2 : 0) +
    (home.has(subjectOf(course.code)) ? 0.05 : 0) -
    // With nothing else to go on, follow the order the department lists.
    (listed >= 0 ? listed * 0.004 : numberOf(course.code) * 0.0004)
  );
}

/** Courses that could fill a requirement, best first. */
export function candidates(
  row: Row, courses: Course[], byCode: Map<string, Course>, have: Set<string>, interest: Map<string, number>, open: Row[] = [], home = new Set<string>(),
): Course[] {
  const titles = new Set([...have].flatMap((code) => {
    const c = byCode.get(code);
    return c && !c.untitled ? [titleKey(c)] : [];
  }));
  const plainHave = new Set([...have].map(plain));
  const covered = new Set([...plainHave].map((c) => STANDS_IN[c]));
  const wide = 'any' in row.rule && !!row.rule.any;
  return courses
    .filter((c) => {
      if (plainHave.has(plain(c.code)) || covered.has(c.code) || !accepts(row.rule, c)) return false;
      const named = 'of' in row.rule && row.rule.of!.length === row.need;
      if (!named && !c.untitled && titles.has(titleKey(c))) return false;
      if (wide && (isSpecial(c) || c.untitled || c.credits[0] < 2 || numberOf(c.code) >= 600)) return false;
      if (!named && c.terms && !c.terms.some((t) => t === 'Fall' || t === 'Spring')) return false;
      if (row.programId === 'gen' && (levelOf(c.code) > 300 || isSpecial(c) || c.credits[0] < 3)) return false;
      return true;
    })
    .map((c) => ({ c, score: pickScore(c, row, open, have, interest, home) }))
    .sort((a, b) => b.score - a.score || a.c.code.localeCompare(b.c.code))
    .map((x) => x.c);
}

/** Choose courses for every open requirement, then lay them out by semester. */
export function buildPlan(input: PlanInput): PlanResult {
  const { courses, programs, choices, taken, semesters, maxCredits, interest, avoid } = input;
  const byCode = new Map(courses.map((c) => [c.code, c]));
  const pinned = new Map(semesters.flatMap((s, i) => s.courses.map((c) => [c, i] as const)));
  const chosen = [...new Set([...taken, ...pinned.keys()])];
  const have = new Set(chosen);
  const home = new Set(choices.map((c) => programs.get(c.id)?.subject).filter((s): s is string => !!s));
  const genEdOnly = new Set<string>();
  const extra = new Set<string>();

  const add = (code: string, depth = 0) => {
    if (have.has(code)) return;
    have.add(code);
    // Prerequisites come along, choosing the option that is already required or fits best.
    const course = byCode.get(code);
    const status = course && checkPrereqs(course, have);
    if (status?.kind === 'missing' && depth < 6)
      for (const group of status.groups) {
        if (group.some((c) => have.has(c))) continue;
        const options = group.filter((c) => byCode.has(c) && !byCode.get(c)!.untitled);
        const required = options.find((c) => openRows().some((r) => accepts(r.rule, byCode.get(c)!)));
        const next = required ?? options.sort((a, b) => numberOf(a) - numberOf(b))[0];
        if (next) add(next, depth + 1);
      }
    chosen.push(code);
  };
  const statuses = (): ProgramStatus[] => matchAll(choices, programs, chosen, byCode);
  const openRows = (): Row[] => statuses().flatMap((s) => s.rows).filter(isOpen);
  const size = (r: Row) => ('gen' in r.rule ? 0 : r.rule.of ? r.rule.of.length - r.need : 10_000 - (r.rule.min ?? 100));

  const unfilled = new Map<string, Row>();
  const fill = (rows: () => Row[], mark?: Set<string>) => {
    for (let guard = 0; guard < 200; guard++) {
      const open = rows().filter((r) => !unfilled.has(r.key));
      if (!open.length) return;
      // The least flexible requirement first, so flexible ones can reuse what it picked.
      // Among named courses, one that stands in for another goes first.
      const standsIn = (r: Row) => ('of' in r.rule && r.rule.of!.some((c) => STANDS_IN[c]) ? 0 : 1);
      const row = open.sort((a, b) => size(a) - size(b) || standsIn(a) - standsIn(b))[0];
      const options = candidates(row, courses, byCode, have, interest, open, home);
      const best = options.find((c) => !avoid?.has(c.code)) ?? options[0];
      if (!best) unfilled.set(row.key, row);
      else {
        add(best.code);
        mark?.add(best.code);
      }
    }
  };
  fill(openRows);

  const isMajor = choices.some((c) => programs.get(c.id)?.kind === 'Major');
  if (isMajor)
    fill(() => matchGenEd(chosen, byCode, statuses()).filter((r) => isOpen(r) && !('gen' in r.rule && IN_MAJOR.has(r.rule.gen[0]))), genEdOnly);

  // Use spare room for electives that match the student's interests.
  const total = () => chosen.reduce((n, c) => n + creditsOf(byCode.get(c)), 0);
  const room = () => Math.min(DEGREE_CREDITS - total(), semesters.length * maxCredits - (total() - taken.reduce((n, c) => n + creditsOf(byCode.get(c)), 0)));
  if (isMajor) {
    const titles = new Set(chosen.map((c) => byCode.get(c)).filter(Boolean).map((c) => titleKey(c!)));
    const liked = courses
      .filter((c) => (interest.get(c.code) ?? 0) > CLEAR_MATCH && !have.has(c.code) && !avoid?.has(c.code) && !c.untitled && !isSpecial(c)
        && c.credits[0] >= 3 && numberOf(c.code) < 500 && (!c.terms || c.terms.some((t) => t === 'Fall' || t === 'Spring')) && !/\d9\d[A-Z]*$|\dH$/.test(c.code) && checkPrereqs(c, have).kind !== 'missing')
      .sort((a, b) => interest.get(b.code)! - interest.get(a.code)!);
    for (const c of liked) {
      if (extra.size >= 6 || room() < creditsOf(c)) break;
      if (titles.has(titleKey(c))) continue;
      titles.add(titleKey(c));
      add(c.code);
      extra.add(c.code);
    }
  }

  const freeCredits = isMajor ? Math.max(0, Math.round(DEGREE_CREDITS - total())) : 0;
  const { result, leftOver } = schedule(chosen.filter((c) => !taken.includes(c)), { ...input, byCode, pinned, freeCredits, light: new Set([...genEdOnly, ...extra]) });
  return { semesters: result, leftOver, unfilled: [...unfilled.values()], freeCredits };
}

interface ScheduleInput extends PlanInput {
  byCode: Map<string, Course>;
  pinned: Map<string, number>;
  /** Gen Eds and electives, spread out between program courses. */
  light: Set<string>;
  freeCredits: number;
}

/** For each course, the other courses in the list that should come first. */
export function comesFirst(codes: string[], taken: string[], byCode: Map<string, Course>): Map<string, Set<string>> {
  const all = new Set(codes);
  const before = new Map(codes.map((c) => [c, new Set<string>()]));
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean => {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return [...(before.get(from) ?? [])].some((c) => reaches(c, to, seen));
  };
  const link = (first: string, then: string) => {
    if (first !== then && all.has(first) && all.has(then) && !reaches(first, then)) before.get(then)!.add(first);
  };
  for (const code of codes) {
    const course = byCode.get(code);
    if (!course) continue;
    const status = checkPrereqs(course, taken);
    if (status.kind === 'missing') for (const group of status.groups) {
      const planned = group.filter((c) => all.has(c));
      if (planned.length) link(planned[0], code);
    }
  }
  for (const [first, then] of USUAL_ORDER) link(first, then);
  const parts = new Map<string, [number, string][]>();
  for (const code of codes) {
    const title = byCode.get(code)?.title ?? '';
    const m = title.match(ROMAN);
    if (m) {
      const key = `${subjectOf(code)}|${title.replace(ROMAN, '')}`;
      parts.set(key, [...(parts.get(key) ?? []), [RANK[m[1]], code]]);
    }
  }
  for (const list of parts.values()) {
    list.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < list.length; i++) if (list[i][0] > list[i - 1][0]) link(list[i - 1][1], list[i][1]);
  }
  return before;
}

function schedule(codes: string[], input: ScheduleInput): { result: Semester[]; leftOver: string[] } {
  const { byCode, pinned, light, freeCredits, semesters, maxCredits, taken } = input;
  const before = comesFirst(codes, taken, byCode);
  const count = semesters.length;
  // Counting back from the last semester says how far along the student is.
  const standing = Math.max(0, SEMESTERS_IN_DEGREE - count);
  const placed = new Map<string, number>(pinned);

  // How many courses are still waiting on this one, one after another.
  const chain = new Map<string, number>();
  const depth = (code: string): number => {
    if (!chain.has(code)) {
      chain.set(code, 0);
      chain.set(code, Math.max(0, ...codes.filter((c) => before.get(c)?.has(code)).map((c) => depth(c) + 1)));
    }
    return chain.get(code)!;
  };
  const earliest = (code: string) => {
    const c = byCode.get(code)!;
    if (isCapstone(c) && levelOf(code) >= 300) return 6;
    return { 100: 0, 200: 1, 300: 3, 400: 5 }[levelOf(code)] ?? 5;
  };

  let waiting = codes.filter((c) => !placed.has(c));
  const load = (i: number) => [...placed].filter(([, s]) => s === i).reduce((n, [c]) => n + creditsOf(byCode.get(c)), 0);
  const ready = (code: string, i: number) => [...before.get(code)!].every((c) => (placed.get(c) ?? Infinity) < i);

  const runsIn = (code: string, i: number) => {
    // A required course listed only for summer or winter still has to go somewhere. checkPlan flags it.
    const terms = byCode.get(code)?.terms?.filter((t) => /Fall|Spring/.test(t));
    return !terms?.length || terms.includes(seasonOf(semesters[i].name));
  };
  const fits = (code: string, i: number) => load(i) + creditsOf(byCode.get(code)) <= maxCredits;
  /** Move something flexible to a later semester so this course fits. */
  const makeRoom = (code: string, i: number): boolean => {
    for (const [other, at] of placed) {
      if (at !== i || pinned.has(other) || depth(other) > 0) continue;
      for (let later = count - 1; later > i; later--) {
        if (!runsIn(other, later) || !fits(other, later)) continue;
        placed.set(other, later);
        if (fits(code, i)) return true;
        placed.set(other, i);
      }
    }
    return false;
  };

  for (let i = 0; i < count; i++) {
    const pinnedLater = [...pinned].filter(([, s]) => s > i).reduce((n, [c]) => n + creditsOf(byCode.get(c)), 0);
    const left = waiting.reduce((n, c) => n + creditsOf(byCode.get(c)), 0) + load(i) + pinnedLater;
    const target = Math.min(maxCredits, Math.max(Math.ceil(left / (count - i)), freeCredits ? 0 : Math.min(12, left)));
    const terms = count - i;
    // A course is urgent when the courses waiting on it need every semester that's left.
    const urgent = (code: string) => depth(code) + 1 >= terms - 1;
    const early = (code: string) => earliest(code) > standing + i;
    const rank = (code: string) =>
      (urgent(code) ? -100 : 0) + (early(code) ? 60 : 0) - 6 * depth(code) + numberOf(code) / 50 + (light.has(code) ? 4 : 0);

    const lightLeft = waiting.filter((c) => light.has(c)).length;
    const lightNow = Math.ceil(lightLeft / terms);
    let lights = 0;
    const attempt = (allow: (code: string) => boolean, limit: number, maxLight = Infinity) => {
      for (const code of waiting.filter((c) => ready(c, i) && runsIn(c, i) && allow(c)).sort((a, b) => rank(a) - rank(b))) {
        const size = creditsOf(byCode.get(code));
        if (load(i) >= target || load(i) + size > limit || (light.has(code) && lights >= maxLight)) continue;
        placed.set(code, i);
        if (light.has(code)) lights++;
      }
      waiting = waiting.filter((c) => !placed.has(c));
    };
    const limit = Math.min(maxCredits, target + 1);
    attempt((c) => urgent(c) && !light.has(c), maxCredits);
    attempt((c) => light.has(c) && !early(c), limit, lightNow);
    attempt((c) => !light.has(c) && !early(c), limit);
    attempt((c) => !early(c), limit);
    attempt((c) => earliest(c) <= standing + i + 1, limit);
    if (i >= count - 3) attempt(() => true, limit);
  }
  // Anything that missed its turn takes the first semester with room.
  for (const code of [...waiting].sort((a, b) => depth(b) - depth(a) || numberOf(a) - numberOf(b))) {
    const last = Math.min(count, ...codes.filter((x) => before.get(x)?.has(code) && placed.has(x)).map((x) => placed.get(x)!));
    const open = Array.from({ length: last }, (_, i) => i).filter((i) => ready(code, i) && runsIn(code, i));
    const spot = open.find((i) => fits(code, i)) ?? open.find((i) => makeRoom(code, i));
    if (spot !== undefined) placed.set(code, spot);
  }
  return {
    result: semesters.map((s, i) => ({ ...s, courses: [...placed].filter(([, at]) => at === i).map(([c]) => c) })),
    leftOver: codes.filter((c) => !placed.has(c)),
  };
}
