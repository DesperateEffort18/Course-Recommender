import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { explainPlan } from '../src/lib/explain';
import { checkPlan, semestersBetween, type Semester } from '../src/lib/plan';
import { buildPlan } from '../src/lib/planner';
import { accepts, assign, IN_MAJOR, isOpen, matchAll, matchGenEd, matchProgram, type Row } from '../src/lib/requirements';
import { CLEAR_MATCH, CourseSearch } from '../src/lib/search';
import type { CatalogData, Choice, Program } from '../src/lib/types';

const load = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const data: CatalogData = load('courses');
const list: Program[] = load('programs');
const programs = new Map(list.map((p) => [p.id, p]));
const byCode = new Map(data.courses.map((c) => [c.code, c]));
const search = new CourseSearch(data.courses, data.subjects);
const pick = (name: string, kind: Program['kind'] = 'Major', option = 0): Choice => ({ id: list.find((p) => p.name === name && p.kind === kind)!.id, option });
const program = (name: string) => programs.get(pick(name).id)!;

const plan = (choices: Choice[], over: { taken?: string[]; interests?: string; semesters?: Semester[]; maxCredits?: number; avoid?: Set<string> } = {}) => {
  const input = {
    courses: data.courses, programs, choices, taken: over.taken ?? [], maxCredits: over.maxCredits ?? 18, avoid: over.avoid,
    semesters: over.semesters ?? semestersBetween('Fall 2027', 'Spring 2031').map((name) => ({ name, courses: [] })),
    interest: search.interestScores(over.interests ?? ''),
  };
  const result = buildPlan(input);
  return { ...result, codes: result.semesters.flatMap((s) => s.courses), at: (code: string) => result.semesters.findIndex((s) => s.courses.includes(code)) };
};
const credits = (codes: string[]) => codes.reduce((n, c) => n + byCode.get(c)!.credits[0], 0);

describe('matching courses to requirements', () => {
  const row = (key: string, need: number, of: string[]): Row => ({ key, programId: 'p', section: '', label: '', need, rule: { need, of }, filled: [] });
  it('moves a course when that lets another one count', () => {
    const rows = [row('a', 1, ['ECON 103', 'ECON 104']), row('b', 1, ['ECON 103', 'ECON 203'])];
    assign(rows, ['ECON 103', 'ECON 104'], byCode);
    expect(rows.every((r) => !isOpen(r))).toBe(true);
  });
  it('counts a course once inside a program', () => {
    const rows = [row('a', 1, ['ECON 103']), row('b', 1, ['ECON 103', 'ECON 104'])];
    assign(rows, ['ECON 103'], byCode);
    expect(rows.flatMap((r) => r.filled)).toEqual(['ECON 103']);
  });
  it('counts a course for two programs', () => {
    const matched = matchAll([pick('Economics'), pick('Computer Science')], programs, ['MATH 131'], byCode);
    expect(matched.map((m) => m.rows.filter((r) => r.filled.includes('MATH 131')).length)).toEqual([1, 1]);
  });
  it('shows only the sections of the chosen option', () => {
    const [bs, ba] = [0, 1].map((o) => matchProgram(program('Computer Science'), o, [], byCode).rows.flatMap((r) => ('need' in r.rule && r.rule.of) || []));
    expect(bs).toContain('COMPSCI 311');
    expect(ba).not.toContain('COMPSCI 311');
  });
  it('accepts honors and harder versions, not easier ones', () => {
    const rule = { need: 1, of: ['MATH 127'] };
    expect(accepts(rule, byCode.get('MATH 131')!)).toBe(true);
    expect(accepts({ need: 1, of: ['MATH 131'] }, byCode.get('MATH 127')!)).toBe(false);
  });
  it('lets one course cover several Gen Eds but only one Social World place', () => {
    const rows = matchGenEd(['ECON 103', 'ECON 104'], byCode);
    expect(rows.filter((r) => r.filled.includes('ECON 103'))).toHaveLength(1);
    const math = matchGenEd(['MATH 131'], byCode).filter((r) => r.filled.length).map((r) => r.label);
    expect(math).toEqual(['Basic Math Skills', 'Analytic Reasoning']);
  });
});

describe('plan generator', () => {
  it('combines two majors and a minor and shares courses between them', () => {
    const choices = [pick('Economics'), pick('Mathematics'), pick('Computer Science', 'Minor')];
    const { codes, unfilled } = plan(choices);
    expect(unfilled).toEqual([]);
    expect(codes).toContain('MATH 131');
    expect(codes).not.toContain('MATH 127');
    expect(new Set(codes).size).toBe(codes.length);
  });
  it('follows interests when there is a choice', () => {
    const film = plan([pick('English')], { interests: 'film' }).codes;
    const science = plan([pick('English')], { interests: 'climate' }).codes;
    const titles = (codes: string[], word: RegExp) => codes.filter((c) => word.test(byCode.get(c)!.title)).length;
    expect(titles(film, /film/i)).toBeGreaterThan(titles(science, /film/i));
    expect(titles(science, /climat/i)).toBeGreaterThan(titles(film, /climat/i));
  });
  it('orders prerequisites and sequences', () => {
    const { at } = plan([pick('Computer Science')]);
    expect(at('CICS 110')).toBeLessThan(at('CICS 160'));
    expect(at('CICS 210')).toBeLessThan(at('COMPSCI 220'));
    expect(at('MATH 131')).toBeLessThan(at('MATH 132'));
  });
  it('keeps the courses a student placed and never repeats what they took', () => {
    const semesters = semestersBetween('Fall 2027', 'Spring 2031').map((name) => ({ name, courses: name === 'Spring 2029' ? ['HISTORY 110'] : [] }));
    const result = plan([pick('Economics')], { semesters, taken: ['ECON 103', 'MATH 127'] });
    expect(result.semesters[3].courses).toContain('HISTORY 110');
    expect(result.codes).not.toContain('ECON 103');
    expect(result.codes).not.toContain('MATH 127');
  });
  it('leaves out courses the student removed when something else fits', () => {
    const first = plan([pick('English')], { interests: 'film' });
    const matched = matchAll([pick('English')], programs, first.codes, byCode)[0];
    const choice = matched.rows.find((r) => 'need' in r.rule && r.rule.any)!.filled[0];
    expect(plan([pick('English')], { interests: 'film', avoid: new Set([choice]) }).codes).not.toContain(choice);
  });
  it('says what does not fit instead of overloading a semester', () => {
    const semesters = [{ name: 'Fall 2027', courses: [] }, { name: 'Spring 2028', courses: [] }];
    const result = plan([pick('Mechanical Engineering')], { semesters, maxCredits: 15 });
    expect(result.leftOver.length).toBeGreaterThan(10);
    for (const s of result.semesters) expect(credits(s.courses)).toBeLessThanOrEqual(15);
  });
  it('explains every course it adds', () => {
    const choices = [pick('Psychology'), pick('Education', 'Minor')];
    const { codes } = plan(choices, { interests: 'children' });
    const matched = matchAll(choices, programs, codes, byCode);
    const interests = new Map([['children', search.interestScores('children')]]);
    const reasons = explainPlan(codes, [], matched, matchGenEd(codes, byCode, matched), interests, byCode);
    for (const c of codes) expect(reasons.get(c), c).not.toEqual([]);
    expect(CLEAR_MATCH).toBeGreaterThan(0);
  });

  const every = list.flatMap((p) => (p.options ?? ['']).map((o, option) => [`${p.name} ${p.kind} ${o}`, p, option] as const));
  it.each(every)('covers %s in four years', (_name, p, option) => {
    const choice = { id: p.id, option };
    const result = plan([choice], { interests: 'environment, art' });
    expect(result.unfilled).toEqual([]);
    expect(result.leftOver).toEqual([]);
    expect(checkPlan(result.semesters, [], byCode)).toEqual([]);
    const matched = matchAll([choice], programs, result.codes, byCode);
    expect(matched[0].rows.filter(isOpen)).toEqual([]);
    if (p.kind === 'Major')
      expect(matchGenEd(result.codes, byCode, matched).filter((r) => isOpen(r) && !IN_MAJOR.has((r.rule as { gen: string[] }).gen[0]))).toEqual([]);
  });
});
