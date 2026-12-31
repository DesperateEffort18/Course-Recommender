import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findPrograms, searchTip } from '../src/lib/programs';
import type { Program } from '../src/lib/types';

const all: Program[] = JSON.parse(readFileSync('public/data/programs.json', 'utf8'));
const majors = all.filter((p) => p.kind === 'Major');
const names = (text: string) => findPrograms(majors, text).map((p) => p.name);

describe('finding a program', () => {
  it('finds every business major by the word business', () => {
    for (const text of ['business', 'Business major', 'busi', 'isenberg', 'business administration'])
      expect(names(text), text).toEqual(expect.arrayContaining([
        'Accounting', 'Finance', 'Hospitality and Tourism Management', 'Management', 'Marketing', 'Operations and Information Management', 'Sport Management',
      ]));
  });
  it.each([
    ['cs', 'Computer Science'], ['psych', 'Psychology'], ['studio arts', 'Art'], ['supply chain', 'Operations and Information Management'],
    ['pre-med', 'Biology'], ['criminal justice', 'Sociology'], ['statistics & data science', 'Statistics and Data Science'], ['hotel', 'Hospitality and Tourism Management'],
    ['engineering', 'Mechanical Engineering'], ['theatre', 'Theater'], ['poli sci', 'Political Science'],
  ])('finds %s', (text, name) => expect(names(text)).toContain(name));
  it('puts name matches first', () => {
    expect(names('eco')[0]).toBe('Economics');
    expect(names('management')[0]).toBe('Management');
  });
  it('shows everything when nothing is typed, and nothing for nonsense', () => {
    expect(names('  ')).toHaveLength(majors.length);
    expect(names('zzxqv')).toEqual([]);
  });
  it('gives every major a school and finds each program by its own name', () => {
    for (const p of all) {
      if (p.kind !== 'Minor') expect(p.school, p.name).toBeTruthy();
      expect(findPrograms(all.filter((x) => x.kind === p.kind), p.name)[0].name).toBe(p.name);
    }
  });
  it('explains searches that are not majors', () => {
    expect(searchTip('Pre-Med')).toMatch(/advising/);
    expect(searchTip('biology')).toBeNull();
  });
});
