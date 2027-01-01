import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creditRange, currentSemester, electiveRoom, nextSemesters, semestersBetween } from '../src/lib/plan';
import { buildPlan } from '../src/lib/planner';
import { CourseSearch } from '../src/lib/search';
import { levelOf, type CatalogData, type Choice, type Program } from '../src/lib/types';

const load = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const data: CatalogData = load('courses');
const list: Program[] = load('programs');
const programs = new Map(list.map((p) => [p.id, p]));
const byCode = new Map(data.courses.map((c) => [c.code, c]));
const search = new CourseSearch(data.courses, data.subjects);
const fresh = (choices: Choice[], interests = '') => buildPlan({
  courses: data.courses, programs, choices, taken: [], maxCredits: 17, interest: search.interestScores(interests),
  semesters: semestersBetween('Fall 2027', 'Spring 2031').map((name) => ({ name, courses: [] })),
}).semesters;
const credits = (codes: string[]) => creditRange(codes, byCode)[0];

describe('which semester comes next', () => {
  it('can still plan spring in January and fall in August', () => {
    expect(nextSemesters(new Date(2027, 0, 1), 2)).toEqual(['Spring 2027', 'Fall 2027']);
    expect(nextSemesters(new Date(2027, 7, 20), 2)).toEqual(['Fall 2027', 'Spring 2028']);
    expect(nextSemesters(new Date(2027, 8, 20), 1)).toEqual(['Spring 2028']);
  });
  it('knows which semester is running', () => {
    const at = (month: number) => currentSemester(new Date(2027, month, 15));
    expect([0, 3, 6, 7, 9, 11].map(at)).toEqual(['Spring 2027', 'Spring 2027', 'Fall 2027', 'Fall 2027', 'Fall 2027', 'Fall 2027']);
  });
});

describe("a freshman's plan", () => {
  const majors = list.filter((p) => p.kind === 'Major');
  it.each(majors.map((p) => [p.name, p.id]))('%s starts with first-year courses', (_, id) => {
    const [fall, spring] = fresh([{ id, option: 0 }]);
    const year = [...fall.courses, ...spring.courses];
    expect(year).toContain('ENGLWRIT 112');
    expect(year.filter((c) => levelOf(c) >= 300)).toEqual([]);
  });
  it('gives undecided students Gen Eds first and leaves room for a major', () => {
    const plan = fresh([], 'Music');
    expect(credits(plan[0].courses)).toBeGreaterThanOrEqual(12);
    expect(credits(plan[1].courses)).toBeGreaterThanOrEqual(12);
    expect(plan[6].courses).toEqual([]);
    expect(plan.slice(0, 2).flatMap((x) => x.courses).every((c) => levelOf(c) < 300)).toBe(true);
    expect(plan.flatMap((s) => s.courses).some((c) => c.startsWith('MUSIC'))).toBe(true);
  });
});

describe('room for electives', () => {
  const plan = [{ name: 'Fall 2027', courses: ['MATH 131', 'ENGLWRIT 112'] }, { name: 'Spring 2028', courses: [] }];
  it('fills up to a usual load', () => expect([...electiveRoom(plan, [], byCode, 17)]).toEqual([['Fall 2027', 10], ['Spring 2028', 17]]));
  it('stops at the 120 credits a degree needs', () => {
    const taken: string[] = [];
    for (const c of data.courses) if (credits(taken) < 108 && c.credits[0] === 4 && !plan[0].courses.includes(c.code)) taken.push(c.code);
    expect([...electiveRoom(plan, taken, byCode, 17).values()].reduce((a, b) => a + b, 0)).toBe(120 - 108 - credits(plan[0].courses));
  });
});
