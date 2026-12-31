import { programName } from './explain';
import { accepts, matchAll, matchGenEd, type ProgramStatus, type Row } from './requirements';
import type { Choice, Course, Program } from './types';

export interface Bucket {
  key: string;
  /** 'Economics', 'Mathematics minor' or 'Gen Ed'. */
  owner: string;
  label: string;
  /** Whether the course fills a place here, or other courses already fill them all. */
  state: 'counts' | 'full';
}

/** Every requirement this course fits, and whether it would fill a place in each. */
export function bucketsFor(
  code: string, codes: string[], choices: Choice[], programs: Map<string, Program>, byCode: Map<string, Course>,
  current?: { statuses: ProgramStatus[]; genEd: Row[] },
): Bucket[] {
  const course = byCode.get(code);
  if (!course) return [];
  // A course that's already in the plan keeps the places it has. Otherwise try adding it.
  const has = codes.includes(code);
  const all = has ? codes : [...codes, code];
  const statuses = has && current ? current.statuses : matchAll(choices, programs, all, byCode);
  const major = statuses.some((s) => s.program.kind === 'Major');
  const genEd = !major ? [] : has && current ? current.genEd : matchGenEd(all, byCode, statuses);
  const find = (rows: Row[], owner: string): Bucket[] => {
    const counted = rows.filter((r) => r.filled.includes(code));
    const rest = counted.length && owner !== 'Gen Ed' ? [] : rows.filter((r) => !counted.includes(r) && accepts(r.rule, course));
    const bucket = (r: Row, state: Bucket['state']) => ({ key: r.key, owner, label: r.label || r.section, state });
    return [...counted.map((r) => bucket(r, 'counts')), ...rest.map((r) => bucket(r, 'full'))];
  };
  return [...statuses.flatMap((s) => find(s.rows, programName(s.program))), ...find(genEd, 'Gen Ed')];
}

/** The programs a course fills a place in, when there are at least two. */
export function doubleCounts(buckets: Bucket[]): string[] {
  const owners = [...new Set(buckets.filter((b) => b.state === 'counts' && b.owner !== 'Gen Ed').map((b) => b.owner))];
  return owners.length > 1 ? owners : [];
}
