import { plain, subjectOf, type Course } from './types';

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

/** Pairs of these courses that are normally taken in order, including numbered parts such as I and II. */
export function usualOrder(codes: string[], byCode: Map<string, Course>): [string, string][] {
  const all = new Set(codes);
  const pairs = USUAL_ORDER.filter(([first, then]) => all.has(first) && all.has(then));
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
    for (let i = 1; i < list.length; i++) if (list[i][0] > list[i - 1][0]) pairs.push([list[i - 1][1], list[i][1]]);
  }
  return pairs.filter(([first, then]) => plain(first) !== plain(then));
}
