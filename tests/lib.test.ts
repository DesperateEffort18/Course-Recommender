import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkPlan, creditRange, decodePlan, encodePlan, findCodes, nextSemesters, readChoices, semestersBetween } from '../src/lib/plan';
import { checkPrereqs } from '../src/lib/prereq';
import { CourseSearch, stem, tokenize, Vectors } from '../src/lib/search';
import type { CatalogData, Course, PageLine, Program } from '../src/lib/types';

const load = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const data: CatalogData = load('courses');
const programs: Program[] = load('programs');
const pages: Record<string, PageLine[]> = load('pages');
const byId = new Map(programs.map((p) => [p.id, p]));
const byCode = new Map(data.courses.map((c) => [c.code, c]));
const search = new CourseSearch(data.courses, data.subjects);
search.vectors = new Vectors(load('vectors'));

const course = (over: Partial<Course>): Course => ({ code: 'X 100', title: 'X', credits: [3, 3], url: '', ...over });

describe('data', () => {
  it('covers the whole university', () => {
    expect(data.courses.length).toBeGreaterThan(3500);
    expect(Object.keys(data.subjects).length).toBeGreaterThan(90);
    expect(programs.filter((p) => p.kind === 'Major').length).toBeGreaterThan(75);
  });
  it('has unique codes, sane credits and clean titles', () => {
    expect(byCode.size).toBe(data.courses.length);
    for (const c of data.courses) {
      expect(c.credits[0], c.code).toBeGreaterThan(0);
      expect(c.credits[1], c.code).toBeLessThanOrEqual(18);
      expect(c.title, c.code).not.toMatch(/\b\d cr\b|\(\s*\)|^\W*$/);
    }
  });
  it('only links programs to courses that exist, at the right place in the text', () => {
    for (const p of programs)
      for (const line of pages[p.page])
        for (const [start, end, code] of line.c ?? []) {
          expect(byCode.has(code), code).toBe(true);
          expect(line.t.slice(start, end)).toContain(code.split(' ').at(-1)!.slice(0, 3));
        }
  });
  it('only requires courses that exist, and only offers options a program has', () => {
    expect(new Set(programs.map((p) => p.id)).size).toBe(programs.length);
    for (const p of programs)
      for (const s of p.sections) {
        for (const o of s.only ?? []) expect(p.options?.[o], p.name).toBeTruthy();
        for (const r of s.rules) {
          if ('note' in r) continue;
          if (r.of) expect(r.of.length, `${p.name}: ${r.label}`).toBeGreaterThanOrEqual(r.need);
          for (const c of r.of ?? []) expect(byCode.has(c), c).toBe(true);
          for (const x of r.any ?? []) expect(data.subjects[x], `${p.name}: ${x}`).toBeTruthy();
        }
      }
  });
  it('matches known catalog facts', () => {
    expect(byCode.get('ECON 103')).toMatchObject({ title: 'Introduction to Microeconomics', credits: [4, 4], genEd: ['SB'] });
    expect(JSON.stringify(programs.find((p) => p.name === 'Economics' && p.kind === 'Major')!.sections)).toContain('ECON 203');
  });
});

describe('search', () => {
  it('finds courses by meaning, not only by words', () => {
    const codes = search.search('hotels and restaurants', {}, 10).map((r) => r.course.code);
    expect(codes).toContain('HT-MGT 240'); // "Lodging Operations Management"
  });
  it('goes straight to a typed course code', () => {
    expect(search.search('econ 103')[0].course.code).toBe('ECON 103');
    expect(search.search('E&C-ENG 361')[0].course.code).toBe('E&C-ENG 361');
  });
  it('prefers the student\'s own subject', () => {
    const top = search.search('machine learning', { subjects: new Set(['COMPSCI']), taken: new Set(['CICS 210']) }, 5).map((r) => r.course.code);
    expect(top).toContain('COMPSCI 389');
    expect(top).toContain('COMPSCI 589');
  });
  it('mixes several interests', () => {
    const titles = search.search('music, psychology', {}, 20).map((r) => r.course.code);
    expect(titles.some((c) => c.startsWith('MUSIC'))).toBe(true);
    expect(titles.some((c) => c.startsWith('PSYCH'))).toBe(true);
  });
  it('respects taken courses and filters', () => {
    const results = search.search('history', { taken: new Set(['HISTORY 110']), filters: { genEd: ['DG'], levels: [100] } }, 50);
    expect(results.length).toBeGreaterThan(3);
    for (const { course: c } of results) {
      expect(c.code).not.toBe('HISTORY 110');
      expect(c.genEd).toContain('DG');
      expect(c.code).toMatch(/ 1\d\d/);
    }
  });
  it('filters by credits, including ranges', () => {
    for (const { course: c } of search.search('literature', { filters: { credits: 4 } }, 50)) {
      expect(c.credits[0]).toBeLessThanOrEqual(4);
      expect(c.credits[1]).toBeGreaterThanOrEqual(4);
    }
  });
  it('returns nothing for nonsense', () => expect(search.search('zzxqv')).toEqual([]));
  it('normalises words', () => {
    expect(tokenize('Intro to AI')).toEqual(['artificial', 'intelligence']);
    expect(stem('films')).toBe('film');
    expect(stem('investments')).toBe(stem('investing'));
  });
});

describe('prerequisites', () => {
  const c = course({ prereq: 'A and (B or C)', prereqGroups: [['CS 1'], ['CS 2', 'CS 3']] });
  it('needs one course from every group', () => {
    expect(checkPrereqs(c, ['CS 1', 'CS 3']).kind).toBe('met');
    expect(checkPrereqs(c, ['CS 1'])).toEqual({ kind: 'missing', groups: [['CS 2', 'CS 3']] });
  });
  it('never claims a course has no prerequisites when none are listed', () => {
    expect(checkPrereqs(course({}), []).kind).toBe('unknown');
  });
  it('accepts honors versions', () => {
    expect(checkPrereqs(course({ prereq: 'x', prereqGroups: [['MATH 131']] }), ['MATH 131H']).kind).toBe('met');
  });
  it('reads real CS prerequisites', () => {
    const algorithms = byCode.get('COMPSCI 311')!;
    expect(checkPrereqs(algorithms, ['CICS 210', 'COMPSCI 250']).kind).toBe('met');
    expect(checkPrereqs(algorithms, ['CICS 210']).kind).toBe('missing');
  });
  it("doesn't call a placement-test alternative missing", () => {
    expect(checkPrereqs(byCode.get('CICS 110')!, []).kind).toBe('text');
  });
});

describe('plan', () => {
  it('starts with the next semester', () => {
    expect(nextSemesters(new Date(2026, 11, 30), 3)).toEqual(['Spring 2027', 'Fall 2027', 'Spring 2028']);
    expect(nextSemesters(new Date(2027, 1, 1), 2)).toEqual(['Fall 2027', 'Spring 2028']);
  });
  it('flags prerequisites planned too late, but not in order', () => {
    const plan = (a: string[], b: string[]) => [{ name: 'Fall 2027', courses: a }, { name: 'Spring 2028', courses: b }];
    const issues = (p: ReturnType<typeof plan>) => checkPlan(p, ['CICS 210'], byCode).filter((w) => w.code === 'COMPSCI 311');
    expect(issues(plan(['COMPSCI 250'], ['COMPSCI 311']))).toEqual([]);
    expect(issues(plan(['COMPSCI 311'], ['COMPSCI 250']))).toHaveLength(1);
  });
  it('adds credit ranges', () => expect(creditRange(['ECON 103', 'ENGLISH 140'], byCode)).toEqual([7, 8]));
  it('round-trips a share link and drops anything unknown', () => {
    const plan = [{ name: 'Fall 2027', courses: ['ECON 103', 'FAKE 999'] }, { name: '<b>', courses: [] }];
    const link = encodePlan(plan, ['E&C-ENG 361'], [{ id: 'Page26088', option: 1 }, { id: 'nope', option: 0 }]);
    expect(decodePlan(link, byCode, byId)).toEqual({
      plan: [{ name: 'Fall 2027', courses: ['ECON 103'] }], taken: ['E&C-ENG 361'], choices: [{ id: 'Page26088', option: 1 }],
    });
    expect(decodePlan('garbage', byCode, byId)).toBeNull();
  });
  it('reads the single program that older links and browsers saved', () => {
    expect(readChoices('Page26088', byId)).toEqual([{ id: 'Page26088', option: 0 }]);
    expect(readChoices('', byId)).toEqual([]);
    const old = btoa(encodeURIComponent(JSON.stringify([[['Fall 2027', ['ECON 103']]], [], 'Page26088'])));
    expect(decodePlan(old, byCode, byId)!.choices).toEqual([{ id: 'Page26088', option: 0 }]);
  });
  it('lists the semesters between two dates', () =>
    expect(semestersBetween('Spring 2027', 'Spring 2028')).toEqual(['Spring 2027', 'Fall 2027', 'Spring 2028']));
  it('finds course codes in a pasted transcript', () =>
    expect(findCodes('Fall 2025 ECON 103 Intro A-\ncics110 B+  E&C-ENG 361; MATH-131 FAKE 101', byCode)).toEqual(['ECON 103', 'CICS 110', 'E&C-ENG 361', 'MATH 131']));
});
