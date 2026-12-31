import { levelOf, subjectOf, type Course, type VectorData } from './types';
import { checkPrereqs } from './prereq';
import { accepts, type Row } from './requirements';

const STOP = new Set(
  `a an and any are as at be by for from has have how i ii iii iv in into is it its of on or other our that the their
  this through to topics using via what which who will with your introduction intro introductory advanced intermediate
  elementary course courses class study studies special seminar honors credit credits prerequisite grade better topic
  student students c want learn like interested interest love about something me my some
  make making take taking start starting get getting works`.split(/\s+/),
);

/** Everyday names for things the catalog words differently. */
const EXPAND: Record<string, string> = {
  ai: 'artificial intelligence', ml: 'machine learning', nlp: 'natural language processing',
  cs: 'computer science', hci: 'human computer interaction', ux: 'user experience', econ: 'economics',
  psych: 'psychology', bio: 'biology', chem: 'chemistry', stats: 'statistics', calc: 'calculus',
  gis: 'geographic information systems', pr: 'public relations', coding: 'programming', sci: 'science',
};

export function tokenize(text: string): string[] {
  const words = text.toLowerCase().replace(/\u2019/g, "'").match(/[a-z][a-z0-9+#]*(?:'[a-z]+)?/g) ?? [];
  return words
    .flatMap((w) => (EXPAND[w] ?? w.replace(/'s$/, '')).split(' '))
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Light stemming so 'films' matches 'film' and 'investing' matches 'investments'. */
export function stem(word: string): string {
  if (word.length <= 4) return word.replace(/([^s])s$/, '$1');
  return word
    .replace(/ies$/, 'y')
    .replace(/(sses|xes|ches|shes)$/, (m) => m.slice(0, -2))
    .replace(/([^su])s$/, '$1')
    .replace(/(ment|ing|ed|or|er)$/, (m, _s, at: number) => (at >= 4 ? '' : m));
}

function decode(base64: string): Int8Array {
  const binary = atob(base64);
  const out = new Int8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export class Vectors {
  readonly dims: number;
  private index: Map<string, number>;
  private words: Int8Array;
  private courses: Int8Array;

  constructor(data: VectorData) {
    this.dims = data.dims;
    this.index = new Map(data.words.map((w, i) => [w, i]));
    this.words = decode(data.wordVectors);
    this.courses = decode(data.courseVectors);
  }

  word(w: string): Float32Array | null {
    const i = this.index.get(w);
    return i === undefined ? null : unit(this.words.subarray(i * this.dims, (i + 1) * this.dims));
  }

  /** Weighted mean of the words, or null when none are in the vocabulary. */
  embed(words: string[]): Float32Array | null {
    const sum = new Float32Array(this.dims);
    let known = 0;
    for (const w of words) {
      const i = this.index.get(w);
      if (i === undefined) continue;
      known++;
      for (let d = 0; d < this.dims; d++) sum[d] += this.words[i * this.dims + d];
    }
    return known ? unit(sum) : null;
  }

  similarity(courseIndex: number, query: Float32Array): number {
    let dot = 0;
    const at = courseIndex * this.dims;
    for (let d = 0; d < this.dims; d++) dot += this.courses[at + d] * query[d];
    return dot / 127;
  }
}

function unit(v: ArrayLike<number>): Float32Array {
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  return Float32Array.from(v, (x) => x / norm);
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

export interface Filters {
  subject?: string;
  levels?: number[];
  genEd?: string[];
  /** 'Fall' or 'Spring' (usual season), or a published term such as 'Spring 2027'. */
  term?: string;
  credits?: number;
  readyOnly?: boolean;
  /** Only courses that count for this requirement. */
  requirement?: Row;
}

export interface Context {
  taken?: Set<string>;
  /** Courses named in the requirements of the student's programs. */
  program?: Set<string>;
  /** Their own subject codes, a mild preference. */
  subjects?: Set<string>;
  filters?: Filters;
}

export interface Result {
  course: Course;
  score: number;
  /** Words from the course title that match the query directly. */
  matched: string[];
  /** A title word close in meaning to a query word, when nothing matched directly. */
  related?: { query: string; title: string };
  inProgram: boolean;
  /** How well the course fits the words typed, before any preference for the student's programs. */
  match?: Match;
  /** Listed a little lower because its prerequisites aren't done yet. */
  early?: boolean;
}

/** Each part runs from 0 to 1, and the score is their average. */
export interface Match {
  score: number;
  /** BM25 over the title, subject and description. */
  keyword: number;
  /** Cosine similarity of word vectors. Missing until they load. */
  meaning?: number;
}

const GENERIC =
  /^(honors )?(independent stud|guided independent|practicum|internship|thesis|research\b|project|colloqui|special (topics|problems)|seminars?$|directed)|course assistant|peer (advising|mentoring)/i;

export function passes(course: Course, filters: Filters, taken: Set<string>): boolean {
  if (taken.has(course.code)) return false;
  if (filters.requirement && !accepts(filters.requirement.rule, course)) return false;
  if (filters.subject && subjectOf(course.code) !== filters.subject) return false;
  if (filters.levels?.length && !filters.levels.includes(Math.min(levelOf(course.code), 500))) return false;
  if (filters.genEd?.length && !filters.genEd.every((g) => course.genEd?.includes(g))) return false;
  if (filters.credits && (filters.credits < course.credits[0] || filters.credits > course.credits[1])) return false;
  if (filters.term) {
    const listed = /\d/.test(filters.term) ? course.offered : course.terms;
    if (!listed?.includes(filters.term)) return false;
  }
  if (filters.readyOnly && checkPrereqs(course, taken).kind === 'missing') return false;
  return true;
}

interface Doc {
  /** stem -> weight: title words count most. */
  terms: Map<string, number>;
  title: string[];
  length: number;
}

export const CLEAR_MATCH = 0.45;

const splitInterests = (query: string) => query.split(/[,;\n]+/).map(tokenize).filter((t) => t.length);

interface InterestScores {
  total: number[];
  keyword: number[];
  meaning?: number[];
}

/** The best interest dominates; matching several at once earns a bonus. */
function combine(parts: InterestScores[], i: number): number {
  const scores = parts.map((p) => p.total[i]).sort((a, b) => b - a);
  return scores[0] + 0.35 * scores.slice(1).reduce((a, b) => a + b, 0);
}

/** The scores for whichever interest this course fits best. */
function bestMatch(parts: InterestScores[], i: number): Match | undefined {
  const best = parts.reduce<InterestScores | undefined>((a, b) => (a && a.total[i] >= b.total[i] ? a : b), undefined);
  return best && { score: best.total[i], keyword: best.keyword[i], meaning: best.meaning?.[i] };
}

export class CourseSearch {
  readonly courses: Course[];
  private docs: Doc[];
  private idf = new Map<string, number>();
  private meanLength: number;
  vectors: Vectors | null = null;

  constructor(courses: Course[], subjects: Record<string, string>) {
    this.courses = courses;
    this.docs = courses.map((c) => {
      const terms = new Map<string, number>();
      const add = (text: string, weight: number) => {
        for (const w of tokenize(text)) terms.set(stem(w), (terms.get(stem(w)) ?? 0) + weight);
      };
      if (!c.untitled) add(c.title, 3);
      add(subjects[subjectOf(c.code)] ?? '', 1.5);
      // Measured before the description: only some subjects publish one, and having one is no penalty.
      const length = [...terms.values()].reduce((a, b) => a + b, 0);
      add((c.description ?? '').replace(/Prerequisites?:.*$/, ''), 0.5);
      return { terms, title: c.untitled ? [] : tokenize(c.title), length };
    });
    this.meanLength = this.docs.reduce((a, d) => a + d.length, 0) / (this.docs.length || 1);
    const df = new Map<string, number>();
    for (const d of this.docs) for (const t of d.terms.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    for (const [t, n] of df) this.idf.set(t, Math.log(1 + (courses.length - n + 0.5) / (n + 0.5)));
  }

  /** BM25 over title, subject and description. */
  private lexical(doc: Doc, stems: string[]): number {
    let score = 0;
    for (const s of stems) {
      const tf = doc.terms.get(s);
      if (tf) score += (this.idf.get(s) ?? 0) * ((tf * 2.2) / (tf + 1.2 * (0.6 + (0.4 * doc.length) / this.meanLength)));
    }
    return score;
  }

  /** For each interest, how well every course matches it. */
  private scoreInterests(interests: string[][]): InterestScores[] {
    return interests.map((words) => {
      const stems = [...new Set(words.map(stem))];
      const vector = this.vectors?.embed(words) ?? null;
      const lex = this.docs.map((d) => this.lexical(d, stems));
      // Scale by a full match of every query word, so matching only the weakest word scores low.
      const best = Math.max(
        ...lex,
        stems.reduce((sum, t) => sum + (this.idf.get(t) ?? 0) * 1.6, 0),
        1e-9,
      );
      const keyword = lex.map((l) => l / best);
      if (!vector) return { total: keyword, keyword };
      const meaning = keyword.map((_, i) => Math.max(0, this.vectors!.similarity(i, vector)));
      return { total: keyword.map((k, i) => 0.5 * k + 0.5 * meaning[i]), keyword, meaning };
    });
  }

  /** How well each course fits a set of interests. Above CLEAR_MATCH is worth telling the student about. */
  interestScores(query: string): Map<string, number> {
    const interests = splitInterests(query);
    const parts = this.scoreInterests(interests);
    return new Map(this.courses.map((c, i) => {
      return [c.code, parts.length ? combine(parts, i) * (GENERIC.test(c.title) ? 0.4 : 1) : 0];
    }));
  }

  /** Each comma-separated interest is scored on its own, so mixing interests works. */
  search(query: string, context: Context = {}, limit = 30): Result[] {
    const { taken = new Set(), program = new Set(), subjects, filters = {} } = context;
    const interests = splitInterests(query);
    const allowed = this.courses.map((c) => passes(c, filters, taken));

    // Typing a course code goes straight to it.
    const wanted = query.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const isCode = /^[A-Z]+\d{3}[A-Z]*$/.test(wanted);

    const total = new Float64Array(this.courses.length);
    const parts = this.scoreInterests(interests);

    this.courses.forEach((c, i) => {
      if (!allowed[i]) return;
      let score = parts.length ? combine(parts, i) : 0.2;
      if (isCode && c.code.replace(/[^A-Z0-9]/g, '').startsWith(wanted)) score += 10;
      if (program.has(c.code)) score += interests.length ? 0.12 : 0.5;
      if (subjects?.has(subjectOf(c.code)) && score > 0.3) score += 0.12;
      if (GENERIC.test(c.title)) score *= 0.4;
      if (checkPrereqs(c, taken).kind === 'missing' && taken.size) score *= 0.93;
      total[i] = score;
    });

    const floor = !interests.length || isCode ? 0 : this.vectors ? 0.22 : 0.05;
    const order = [...total.keys()]
      .filter((i) => allowed[i] && total[i] > floor)
      .sort((a, b) => total[b] - total[a] || this.courses[a].code.localeCompare(this.courses[b].code));

    const queryWords = [...new Set(interests.flat())];
    const seenTitles = new Set<string>();
    const results: Result[] = [];
    for (const i of order) {
      const course = this.courses[i];
      // Cross-listed and honors twins share a title; show the first.
      const key = course.title.toLowerCase().replace(/^honors /, '').replace(/[\s:-]*honors$/, '');
      if (interests.length && !isCode && seenTitles.has(key)) continue;
      seenTitles.add(key);
      const early = taken.size > 0 && checkPrereqs(course, taken).kind === 'missing';
      results.push({ course, score: total[i], early, inProgram: program.has(course.code), match: isCode ? undefined : bestMatch(parts, i), ...this.explain(i, queryWords) });
      if (results.length === limit) break;
    }
    return results;
  }

  private explain(i: number, queryWords: string[]): Pick<Result, 'matched' | 'related'> {
    const stems = new Set(queryWords.map(stem));
    const matched = [...new Set(this.docs[i].title.filter((w) => stems.has(stem(w))))];
    if (matched.length || !this.vectors) return { matched };
    let related: Result['related'];
    let best = 0.45;
    for (const q of queryWords) {
      const a = this.vectors.word(q);
      if (!a) continue;
      for (const t of this.docs[i].title) {
        const b = this.vectors.word(t);
        const s = b ? dot(a, b) : 0;
        if (s > best) {
          best = s;
          related = { query: q, title: t };
        }
      }
    }
    return { matched, related };
  }
}
