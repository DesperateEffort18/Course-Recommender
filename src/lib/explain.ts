import { comesFirst } from './planner';
import { STANDS_IN, type ProgramStatus, type Row } from './requirements';
import { CLEAR_MATCH } from './search';
import { plain, type Course, type Program } from './types';

export interface Reason {
  text: string;
  /** The requirement this course is counted for, when another course could take its place. */
  row?: Row;
}

export const programName = (p: Program) => (p.kind === 'Minor' ? `${p.name} minor` : p.kind === 'Associate' ? `${p.name} (associate)` : p.name);

/** Why each planned course is there, most important reason first. */
export function explainPlan(
  codes: string[], taken: string[], statuses: ProgramStatus[], genEd: Row[], interests: Map<string, Map<string, number>>, byCode: Map<string, Course>,
): Map<string, Reason[]> {
  const before = comesFirst(codes, taken, byCode);
  return new Map(codes.map((code) => {
    const reasons: Reason[] = [];
    for (const { program, rows } of statuses)
      for (const row of rows) {
        if (!row.filled.includes(code) || !('need' in row.rule)) continue;
        const named = row.rule.of?.length === row.need;
        const replaces = named && !row.rule.of!.some((c) => plain(c) === plain(code)) ? STANDS_IN[plain(code)] : undefined;
        reasons.push(
          replaces ? { text: `Usually accepted in place of ${replaces} for ${programName(program)}` }
          : named ? { text: `Required for ${programName(program)}` }
          : { text: `${programName(program)}: ${row.label.replace(/ \(.*\)$/, '')}`, row },
        );
      }
    const general = genEd.filter((r) => r.filled.includes(code));
    if (general.length) reasons.push({ text: `Gen Ed: ${general.map((r) => r.label).join(', ')}`, row: reasons.length ? undefined : general[0] });
    if (!reasons.length) {
      const next = codes.find((c) => before.get(c)?.has(code));
      if (next) reasons.push({ text: `Comes before ${next}` });
    }
    // An interest only explains a course the student could have skipped.
    const optional = !reasons.length || reasons.some((r) => r.row);
    const likes = !optional ? [] : [...interests].filter(([, scores]) => (scores.get(code) ?? 0) > CLEAR_MATCH).map(([name]) => name);
    if (likes.length) reasons.push({ text: `Matches your interest in ${likes.slice(0, 2).join(' and ')}` });
    return [code, reasons];
  }));
}
