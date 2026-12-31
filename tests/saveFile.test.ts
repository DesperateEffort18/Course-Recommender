import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readSave, saveName, writeSave, type Saved } from '../src/lib/saveFile';
import type { Course, Goals, Program } from '../src/lib/types';

const courses: Course[] = JSON.parse(readFileSync('public/data/courses.json', 'utf8')).courses;
const programs: Program[] = JSON.parse(readFileSync('public/data/programs.json', 'utf8'));
const byCode = new Map(courses.map((c) => [c.code, c]));
const byId = new Map(programs.map((p) => [p.id, p]));
const defaults: Goals = { interests: [], start: 'Spring 2027', finish: 'Fall 2030', maxCredits: 17 };
const read = (file: unknown) => readSave(typeof file === 'string' ? file : JSON.stringify(file), byCode, byId, defaults);

const saved: Saved = {
  choices: [{ id: programs[0].id, option: 0 }, { id: programs[5].id, option: 0 }],
  taken: ['E&C-ENG 361', 'CICS 110'],
  goals: { interests: ['Café culture', 'Law'], start: 'Fall 2027', finish: 'Spring 2029', maxCredits: 15 },
  plan: [{ name: 'Fall 2027', courses: ['ECON 103'] }, { name: 'Spring 2028', courses: [] }],
  suggested: ['ECON 103'],
  removed: ['MATH 131'],
};

describe('saving to a file', () => {
  it('brings everything back exactly', () => expect(read(writeSave(saved))).toEqual({ saved, dropped: [] }));
  it('refuses files that are not from this app', () => {
    for (const text of ['', 'hello', 'null', '[]', '"x"', '{"plan":[]}', '{"app":"other"}']) expect(read(text), text).toBeNull();
  });
  it('leaves out what the catalog no longer has, and says so', () => {
    const file = { ...JSON.parse(writeSave(saved)), taken: ['CICS 110', 'FAKE 999'], choices: [saved.choices[0], { id: 'nope' }] };
    expect(read(file)!.dropped).toEqual(['FAKE 999', 'nope']);
    expect(read(file)!.saved.taken).toEqual(['CICS 110']);
    expect(read(file)!.saved.choices).toEqual([saved.choices[0]]);
  });
  it('survives a damaged file', () => {
    const { saved: s } = read({
      app: 'umass-course-recommender', choices: 7, taken: ['ECON 103', 'ECON 103', 4], suggested: {}, goals: { start: 'soon', maxCredits: 900 },
      plan: [null, { name: '<b>' }, { name: 'Fall 2027', courses: ['ECON 103', 'CICS 110'] }, { name: 'Spring 2027', courses: ['CICS 110'] }],
    })!;
    expect(s).toEqual({
      choices: [], taken: ['ECON 103'], goals: defaults, suggested: [], removed: [],
      plan: [{ name: 'Spring 2027', courses: [] }, { name: 'Fall 2027', courses: ['CICS 110'] }],
    });
  });
  it('moves old goals up to the next semester', () => {
    const goals = { ...saved.goals, start: 'Fall 2024', finish: 'Spring 2026' };
    expect(read(writeSave({ ...saved, goals }))!.saved.goals).toMatchObject({ start: 'Spring 2027', finish: 'Spring 2027' });
  });
  it('names the file by date', () => expect(saveName(new Date(2027, 0, 5))).toBe('course-plan-backup-2027-01-05.json'));
});
