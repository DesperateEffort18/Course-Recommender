import type { Program } from './types';

const fold = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

/** 0 when every word typed starts a word in the text. Higher is a better match. */
function matchText(text: string, words: string[], q: string): number {
  const t = fold(text);
  if (t === q) return 4;
  if (t.startsWith(q)) return 3;
  const parts = t.split(' ');
  return words.every((w) => parts.some((p) => p.startsWith(w))) ? 2 : 0;
}

/**
 * Programs matching what someone typed, best first. Names count most, then the everyday
 * words listed for a program, so 'business' finds every major in the business school.
 */
export function findPrograms(programs: Program[], text: string): Program[] {
  const q = fold(text).replace(/\s*\b(majors?|minors?|degree)$/, '').trim();
  if (!q) return programs;
  const words = q.split(' ');
  return programs
    .map((p) => ({ p, score: matchText(p.name, words, q) * 10 || Math.max(0, ...[...p.terms, p.school ?? ''].map((t) => matchText(t, words, q))) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name))
    .map((x) => x.p);
}

/** Group a list by school, keeping the order in which each school first appears. */
export function bySchool(programs: Program[]): [string, Program[]][] {
  const groups = new Map<string, Program[]>();
  for (const p of programs) groups.set(p.school ?? '', [...(groups.get(p.school ?? '') ?? []), p]);
  return [...groups];
}

/** Common searches that aren't majors at UMass, so an empty or odd result needs explaining. */
export function searchTip(text: string): string | null {
  if (/^pre.?(med|health|dent|law|pa\b)/i.test(text.trim())) return "Pre-med and pre-law are advising tracks, not majors. You can follow them with any major.";
  if (/^(undecided|undeclared|exploratory)/i.test(text.trim())) return "Undecided? Pick a major you're considering to see what it would take. You can change it any time.";
  return null;
}
