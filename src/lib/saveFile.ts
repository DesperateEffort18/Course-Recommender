import { bySemester, readChoices, semestersBetween, type Semester } from './plan';
import type { Choice, Course, Goals, Program } from './types';

/** Everything a student chose. This is what the browser remembers, and what a saved file holds. */
export interface Saved {
  choices: Choice[];
  taken: string[];
  goals: Goals;
  plan: Semester[];
  suggested: string[];
  removed: string[];
}

const APP = 'umass-course-recommender';
const SEMESTER = /^(Fall|Spring|Summer|Winter) \d{4}$/;

export const writeSave = (saved: Saved) => JSON.stringify({ app: APP, version: 1, ...saved }, null, 1);

export const fileDate = (day: Date) => [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

export const saveName = (today: Date) => `course-plan-backup-${fileDate(today)}.json`;

/** Move goals that start in a past semester up to the next one. */
export function currentGoals(goals: Goals, next: string): Goals {
  const start = bySemester(goals.start, next) < 0 ? next : goals.start;
  return { ...goals, start, finish: bySemester(goals.finish, start) < 0 ? start : goals.finish };
}

/**
 * Read a saved file, or return null if it isn't one. The file may be old or edited by hand,
 * so anything the current catalog doesn't have is left out and listed in `dropped`.
 */
export function readSave(text: string, known: Map<string, Course>, programs: Map<string, Program>, defaults: Goals): { saved: Saved; dropped: string[] } | null {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (file?.app !== APP) return null;

  const dropped = new Set<string>();
  const strings = (list: unknown) => (Array.isArray(list) ? [...new Set(list.filter((x): x is string => typeof x === 'string'))] : []);
  const codes = (list: unknown) => strings(list).filter((c) => known.has(c) || (dropped.add(c), false));

  const taken = codes(file.taken);
  const used = new Set(taken);
  const plan = new Map<string, string[]>();
  for (const item of Array.isArray(file.plan) ? file.plan : []) {
    if (!SEMESTER.test(item?.name) || plan.has(item.name)) continue;
    const list = codes(item.courses).filter((c) => !used.has(c));
    list.forEach((c) => used.add(c));
    plan.set(item.name, list);
  }

  const g = (file.goals ?? {}) as Partial<Goals>;
  const start = SEMESTER.test(g.start ?? '') ? g.start! : defaults.start;
  const finish = SEMESTER.test(g.finish ?? '') ? g.finish! : defaults.finish;
  const goals = currentGoals({
    interests: strings(g.interests),
    start,
    finish: semestersBetween(start, finish).length ? finish : start,
    maxCredits: Number.isInteger(g.maxCredits) && g.maxCredits! >= 12 && g.maxCredits! <= 20 ? g.maxCredits! : defaults.maxCredits,
  }, defaults.start);

  const choices = readChoices(file.choices, programs);
  if (Array.isArray(file.choices))
    for (const c of file.choices) if (typeof c?.id === 'string' && !programs.has(c.id) && !readChoices([c], programs).length) dropped.add(c.id);

  return {
    saved: {
      choices, taken, goals,
      plan: [...plan].map(([name, courses]) => ({ name, courses })).sort((a, b) => bySemester(a.name, b.name)),
      suggested: strings(file.suggested).filter((c) => used.has(c) && !taken.includes(c)),
      removed: strings(file.removed).filter((c) => known.has(c)),
    },
    dropped: [...dropped],
  };
}

/** Hand the student a file. Browsers put it in Downloads or ask where to keep it. */
export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** False in browsers set to block site data, where nothing survives closing the page. */
export function browserRemembers(): boolean {
  try {
    localStorage.setItem('check', '1');
    localStorage.removeItem('check');
    return true;
  } catch {
    return false;
  }
}
