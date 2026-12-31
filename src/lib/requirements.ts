import { numberOf, plain, subjectOf, type Choice, type Course, type CourseRule, type Program } from './types';

/** A requirement that applies to this student, with somewhere to put the courses that count for it. */
export interface Row {
  key: string;
  programId: string;
  section: string;
  label: string;
  need: number;
  rule: CourseRule | { gen: string[] };
  /** Courses counted here, taken ones first. */
  filled: string[];
}

export interface ProgramStatus {
  program: Program;
  option: number;
  rows: Row[];
  notes: { section: string; text: string }[];
}

/** Taking the harder course is usually accepted in place of the easier one. */
export const STANDS_IN: Record<string, string> = {
  'MATH 131': 'MATH 127', 'MATH 132': 'MATH 128', 'PHYSICS 151': 'PHYSICS 131', 'PHYSICS 152': 'PHYSICS 132',
  'ECON 103': 'RES-ECON 102', 'CHEM 121': 'CHEM 111', 'CHEM 122': 'CHEM 112',
};

/** Independent studies, practica and teaching assistantships need a sponsor, so they are never suggested. */
export const isSpecial = (course: Course) =>
  /\d(?:96|98)[A-Z]*$|499[A-Z]*$/.test(course.code) || /practicum|independent stud|internship|thesis|colloqui|teaching assist|course assist/i.test(course.title);

const GEN_ED_RULES: [label: string, gen: string[]][] = [
  ['College Writing', ['CW']],
  ['Basic Math Skills', ['R1']],
  ['Analytic Reasoning', ['R2']],
  ['Biological Science', ['BS']],
  ['Physical Science', ['PS']],
  ['Literature or Arts', ['AL', 'AT']],
  ['Historical Studies', ['HS']],
  ['Social and Behavioral Sciences', ['SB']],
  ['One more Social World course', ['AL', 'AT', 'SB', 'I', 'SI']],
  ['Diversity: United States', ['DU']],
  ['Diversity: Global', ['DG']],
  ['Junior Year Writing', ['JYW']],
  ['Integrative Experience', ['IE']],
];
/** One course can meet only one of these. Every other Gen Ed can overlap. */
export const SHARED_POOL = new Set(['BS', 'PS', 'AL', 'HS', 'SB']);
/** Majors normally build these two in, so the planner leaves them to the major. */
export const IN_MAJOR = new Set(['JYW', 'IE']);

const quantity = (n: number) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] ?? String(n);

export function describeRule(rule: CourseRule): string {
  if (rule.label) return rule.label;
  if (rule.of?.length === rule.need) return '';
  return `${quantity(rule.need)} of these`;
}

export function accepts(rule: Row['rule'], course: Course): boolean {
  if ('gen' in rule) return rule.gen.some((g) => course.genEd?.includes(g));
  const code = plain(course.code);
  if (rule.of) return rule.of.some((c) => c === course.code || plain(c) === code || STANDS_IN[code] === plain(c));
  const n = numberOf(course.code);
  return !!rule.any?.includes(subjectOf(course.code)) && n >= (rule.min ?? 100) && n <= (rule.max ?? 999);
}

/** Lower is more specific: a named course, then short lists, then 'any 300-level course'. */
const breadth = (rule: Row['rule']) => ('gen' in rule ? 0 : rule.of ? rule.of.length : 10_000 - (rule.min ?? 100));

export function rowsFor(program: Program, option: number): ProgramStatus {
  const status: ProgramStatus = { program, option, rows: [], notes: [] };
  program.sections.forEach((section, s) => {
    if (section.only && !section.only.includes(option)) return;
    section.rules.forEach((rule, r) => {
      if ('note' in rule) status.notes.push({ section: section.title, text: rule.note });
      else
        status.rows.push({
          key: `${program.id}/${s}/${r}`, programId: program.id, section: section.title,
          label: describeRule(rule), need: rule.need, rule, filled: [],
        });
    });
  });
  return status;
}

/**
 * Give each course to at most one row, filling as many places as possible.
 * Courses are placed in order and never dropped later, so pass taken courses first.
 */
export function assign(rows: Row[], codes: string[], byCode: Map<string, Course>): void {
  const order = [...rows].sort((a, b) => breadth(a.rule) - breadth(b.rule));
  for (const row of rows) row.filled = [];
  const place = (code: string, seen: Set<Row>): boolean => {
    const course = byCode.get(code);
    if (!course) return false;
    const fits = order.filter((row) => !seen.has(row) && accepts(row.rule, course));
    for (const row of fits)
      if (row.filled.length < row.need) {
        row.filled.push(code);
        return true;
      }
    // Every place is taken, so see whether a course already there can move to another row.
    for (const row of fits) {
      if (seen.has(row)) continue;
      seen.add(row);
      for (const [i, other] of row.filled.entries())
        if (place(other, seen)) {
          row.filled[i] = code;
          return true;
        }
    }
    return false;
  };
  for (const code of codes) place(code, new Set());
}

export function matchProgram(program: Program, option: number, codes: string[], byCode: Map<string, Course>): ProgramStatus {
  const status = rowsFor(program, option);
  assign(status.rows, codes, byCode);
  return status;
}

export function matchAll(choices: Choice[], programs: Map<string, Program>, codes: string[], byCode: Map<string, Course>) {
  return choices.flatMap(({ id, option }) => {
    const program = programs.get(id);
    return program ? [matchProgram(program, option, codes, byCode)] : [];
  });
}

/** University-wide requirements. Pass the matched programs so writing inside the major counts. */
export function matchGenEd(codes: string[], byCode: Map<string, Course>, matched: ProgramStatus[] = []): Row[] {
  const rows: Row[] = GEN_ED_RULES.map(([label, gen], i) => ({
    key: `gen/${i}`, programId: 'gen', section: 'General Education', label, need: 1, rule: { gen }, filled: [],
  }));
  const gen = (row: Row) => (row.rule as { gen: string[] }).gen;
  assign(rows.filter((r) => SHARED_POOL.has(gen(r)[0])), codes, byCode);
  for (const row of rows) {
    if (SHARED_POOL.has(gen(row)[0])) continue;
    let found = codes.find((c) => gen(row).some((g) => byCode.get(c)?.genEd?.includes(g)));
    if (!found && IN_MAJOR.has(gen(row)[0])) {
      const wording = gen(row)[0] === 'IE' ? /integrative experience/i : /junior.year writing/i;
      found = matched.flatMap((m) => m.rows).find((r) => wording.test(r.label) && r.filled.length)?.filled[0]
        ?? codes.find((c) => wording.test(byCode.get(c)?.title ?? ''));
    }
    if (found) row.filled = [found];
  }
  return rows;
}

export const isOpen = (row: Row) => row.filled.length < row.need;

/** Places filled out of places needed, across a program's course rules. */
export function progress(rows: Row[], counted: (code: string) => boolean = () => true): [number, number] {
  return [
    rows.reduce((n, r) => n + r.filled.filter(counted).length, 0),
    rows.reduce((n, r) => n + r.need, 0),
  ];
}
