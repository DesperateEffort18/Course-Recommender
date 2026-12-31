import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { courseGraph, linkCourses } from '../src/lib/graph';
import { bucketsFor, doubleCounts } from '../src/lib/overlap';
import { checkPlan, moveCourse, previewMove } from '../src/lib/plan';
import { CourseSearch, Vectors } from '../src/lib/search';
import type { CatalogData, Program } from '../src/lib/types';

const load = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const data: CatalogData = load('courses');
const programs: Program[] = load('programs');
const byCode = new Map(data.courses.map((c) => [c.code, c]));
const byId = new Map(programs.map((p) => [p.id, p]));
const id = (name: string, kind: string) => programs.find((p) => p.name === name && p.kind === kind)!.id;

const plan = [
  { name: 'Fall 2027', courses: ['COMPSCI 250'] },
  { name: 'Spring 2028', courses: ['COMPSCI 311'] },
  { name: 'Fall 2028', courses: [] },
];
const preview = (code: string, to: string, p = plan, taken = ['CICS 210'], limit = 17) => previewMove(p, taken, byCode, limit, code, to);

describe('checking a move before it happens', () => {
  it('moves a course and leaves the rest alone', () => {
    expect(moveCourse(plan, 'COMPSCI 311', 'Fall 2028').map((s) => s.courses)).toEqual([['COMPSCI 250'], [], ['COMPSCI 311']]);
    expect(moveCourse(plan, 'ECON 103', 'Fall 2028')[2].courses).toEqual(['ECON 103']);
  });
  it('warns when a course lands before its prerequisite', () =>
    expect(preview('COMPSCI 311', 'Fall 2027')).toMatchObject([{ code: 'COMPSCI 311', kind: 'prereq' }]));
  it('warns about the courses that depend on the one being moved', () =>
    expect(preview('COMPSCI 250', 'Fall 2028', plan, ['CICS 210', 'MATH 132'])).toMatchObject([{ code: 'COMPSCI 311', semester: 'Spring 2028', kind: 'prereq' }]));
  it('says nothing about a safe move, or about problems that were already there', () => {
    expect(preview('COMPSCI 311', 'Fall 2028')).toEqual([]);
    const broken = moveCourse(plan, 'COMPSCI 311', 'Fall 2027');
    expect(preview('ECON 103', 'Fall 2028', broken)).toEqual([]);
  });
  it('warns about the wrong season', () => {
    const fallOnly = data.courses.find((c) => c.terms?.join() === 'Fall' && !c.prereq)!;
    expect(preview(fallOnly.code, 'Spring 2028')).toMatchObject([{ code: fallOnly.code, kind: 'season' }]);
    expect(preview(fallOnly.code, 'Fall 2028')).toEqual([]);
  });
  it("warns past the student's own credit limit", () =>
    expect(preview('ECON 103', 'Fall 2027', plan, ['CICS 210'], 7)).toMatchObject([{ semester: 'Fall 2027', kind: 'credits', text: 'is 8 credits, over your limit of 7' }]));
  it('warns when numbered courses are out of order', () => {
    const calc = [{ name: 'Fall 2027', courses: ['MATH 132'] }, { name: 'Spring 2028', courses: ['MATH 131'] }];
    expect(checkPlan(calc, [], byCode)).toMatchObject([{ code: 'MATH 132', kind: 'order' }]);
    expect(checkPlan([calc[0]], ['MATH 131'], byCode)).toEqual([]);
  });
  it('treats moving a finished course back into the plan as no longer finished', () =>
    expect(preview('CICS 210', 'Fall 2028').map((w) => w.code)).toContain('COMPSCI 311'));
});

describe('double counting', () => {
  const choices = [{ id: id('Computer Science', 'Major'), option: 0 }, { id: id('Mathematics', 'Minor'), option: 0 }];
  it('finds a course that fills a place in a major and a minor', () => {
    const both = data.courses.filter((c) => c.code.startsWith('MATH ') && doubleCounts(bucketsFor(c.code, [], choices, byId, byCode)).length);
    expect(both.map((c) => c.code)).toContain('MATH 132');
    expect(doubleCounts(bucketsFor('MATH 132', [], choices, byId, byCode))).toEqual(['Computer Science', 'Mathematics minor']);
  });
  it('ignores a course that only counts once, and one program alone', () => {
    expect(doubleCounts(bucketsFor('COMPSCI 311', [], choices, byId, byCode))).toEqual([]);
    expect(doubleCounts(bucketsFor('MATH 132', [], choices.slice(0, 1), byId, byCode))).toEqual([]);
  });
  it('shows a requirement as full once other courses fill it', () => {
    const one = [{ id: id('Computer Science', 'Major'), option: 0 }];
    const gen = bucketsFor('HISTORY 101', ['HISTORY 100'], one, byId, byCode).filter((b) => b.label === 'Historical Studies');
    expect(gen).toMatchObject([{ owner: 'Gen Ed', state: 'full' }]);
  });
});

describe('the prerequisite graph', () => {
  const links = linkCourses(data.courses, byCode);
  const graph = (code: string, taken: string[] = [], planned: [string, number][] = []) => courseGraph(code, byCode, links, new Set(taken), new Map(planned));
  const states = (g: ReturnType<typeof graph>, layer: number) => Object.fromEntries(g.layers[layer].map((n) => [n.code, n.state]));

  it('shows what is done, planned, late and still needed', () => {
    expect(states(graph('COMPSCI 311', ['CICS 210'], [['COMPSCI 250', 0], ['COMPSCI 311', 1]]), 1)).toEqual({ 'CICS 210': 'taken', 'COMPSCI 250': 'planned' });
    expect(states(graph('COMPSCI 311', [], [['COMPSCI 250', 2], ['COMPSCI 311', 1]]), 1)).toEqual({ 'CICS 210': 'needed', 'COMPSCI 250': 'late' });
  });
  it('separates the courses it opens from those that need more', () => {
    const few = graph('COMPSCI 240', []).layers[3];
    expect(few.find((n) => n.code === 'COMPSCI 383')).toMatchObject({ state: 'locked', needs: expect.stringContaining('CICS 210') });
    expect(states(graph('COMPSCI 240', ['CICS 210']), 3)['COMPSCI 383']).toBe('open');
  });
  it('uses the usual order when the guide lists no prerequisites, and marks it', () =>
    expect(graph('MATH 132').layers[1]).toMatchObject([{ code: 'MATH 131', usual: true }]));
  it('never repeats a course or draws an edge to one that is not shown', () => {
    for (const c of data.courses) {
      const g = graph(c.code, ['CICS 210', 'MATH 131'], [['COMPSCI 311', 2]]);
      const shown = g.layers.flat().map((n) => n.code);
      expect(new Set(shown).size, c.code).toBe(shown.length);
      for (const e of g.edges) expect(shown, c.code).toEqual(expect.arrayContaining([e.from, e.to]));
    }
  });
});

describe('match scores', () => {
  const search = new CourseSearch(data.courses, data.subjects);
  it('averages keywords and meaning, and stays between 0 and 1', () => {
    expect(search.search('machine learning')[0].match).toMatchObject({ meaning: undefined });
    search.vectors = new Vectors(load('vectors'));
    for (const { match } of search.search('machine learning and optimization')) {
      expect(match!.score).toBeCloseTo((match!.keyword + match!.meaning!) / 2);
      for (const n of Object.values(match!)) expect(n).toBeGreaterThanOrEqual(0), expect(n).toBeLessThanOrEqual(1.001);
    }
    expect(search.search('COMPSCI 383')[0].match).toBeUndefined();
  });
});
