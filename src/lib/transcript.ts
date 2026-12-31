import type { Course } from './types';

export type Outcome = 'passed' | 'in progress' | 'no credit';

export interface TranscriptCourse {
  code: string;
  outcome: Outcome;
  grade?: string;
}

export interface Transcript {
  courses: TranscriptCourse[];
  /** Codes in a UMass subject that this year's guide doesn't have. */
  unknown: string[];
}

const CODE = /([A-Za-z][A-Za-z&-]*(?:[ -][A-Za-z&]+)?)[ \t-]*(\d{3}[A-Za-z]{0,3})\b/g;
const PASSED = /^(A-?|B[+-]?|C[+-]?|CD|D\+?|P|S|SAT|T|TR|CR)$/;
const UNFINISHED = /^(INC|Inc|Y|IP)$/;
const NO_CREDIT = /^(F|IF|W|WP|WF|DR|NR|AUD|Aud|U|NP|NC)$/;
const isGrade = (t: string) => PASSED.test(t) || UNFINISHED.test(t) || NO_CREDIT.test(t);
const isCredits = (t: string) => /^\d{1,3}\.\d{1,3}$/.test(t);

/** Read what follows a course code on its line: title, credits attempted and earned, grade, points. */
function outcomeOf(rest: string): { outcome: Outcome; grade?: string } {
  const tokens = rest.trim().split(/\s+/).filter(Boolean);
  const numbers = tokens.flatMap((t, i) => (isCredits(t) ? [i] : []));
  // A letter before the credits belongs to the title, as in 'Vitamin C 3.000'.
  const grade = numbers.length
    ? tokens.slice(numbers[0] + 1).find(isGrade) ?? (numbers.length === 1 && tokens.length === numbers[0] + 1 && isGrade(tokens[numbers[0] - 1]) ? tokens[numbers[0] - 1] : undefined)
    : tokens.slice(-1).find(isGrade);
  if (grade) return { grade, outcome: PASSED.test(grade) ? 'passed' : UNFINISHED.test(grade) ? 'in progress' : 'no credit' };
  // Credits attempted but not earned, with no grade yet: the student is taking it now.
  if (numbers.length >= 2 && Number(tokens[numbers[1]]) === 0) return { outcome: 'in progress' };
  return { outcome: 'passed' };
}

/**
 * Find the courses in the text of a transcript, or in any pasted list of course codes.
 * When a course was repeated the last finished attempt decides, as it does at UMass.
 */
export function readTranscript(text: string, known: Map<string, Course>): Transcript {
  const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const codes = new Map([...known.keys()].map((c) => [squash(c), c]));
  const subjects = new Map([...known.keys()].map((c) => c.slice(0, c.lastIndexOf(' '))).map((s) => [squash(s), s]));
  const find = (words: string, number: string): string | { unknown: string } | null => {
    // 'Micro ECON 103': the words before the subject can run into it.
    for (const subject of [words, words.split(' ').at(-1)!]) {
      const code = codes.get(squash(subject + number)) ?? codes.get(squash(subject + number.replace(/H$/i, '')));
      if (code) return code;
    }
    const subject = subjects.get(squash(words)) ?? subjects.get(squash(words.split(' ').at(-1)!));
    return subject ? { unknown: `${subject} ${number.toUpperCase()}` } : null;
  };

  const found = new Map<string, TranscriptCourse>();
  const unknown = new Set<string>();
  const lines = text.split(/\r?\n/);
  // Transfer sections list the other college's courses, then the UMass ones they became.
  const converts = lines.map((l) => /transferred to term/i.test(l));
  let elsewhere = false;
  lines.forEach((line, n) => {
    if (/\b(transfer|test|other) credits? (from|applied)/i.test(line)) {
      const next = lines.findIndex((l, i) => i > n && /\b(transfer|test|other) credits? (from|applied)/i.test(l));
      elsewhere = converts.slice(n, next < 0 ? undefined : next).includes(true);
    }
    if (converts[n]) elsewhere = false;
    if (elsewhere) return;
    const hits = [...line.matchAll(CODE)].flatMap((m) => {
      const code = find(m[1], m[2]);
      return code ? [{ code, start: m.index, end: m.index + m[0].length }] : [];
    });
    hits.forEach((hit, i) => {
      if (typeof hit.code !== 'string') {
        unknown.add(hit.code.unknown);
        return;
      }
      const result = outcomeOf(line.slice(hit.end, hits[i + 1]?.start));
      if (result.outcome === 'in progress' && found.get(hit.code)?.outcome === 'passed') return;
      found.set(hit.code, { code: hit.code, ...result });
    });
  });
  return { courses: [...found.values()], unknown: [...unknown] };
}
