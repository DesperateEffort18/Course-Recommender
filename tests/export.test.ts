import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { filterByText, sortCourses, whenOffered } from '../src/lib/catalog';
import { pdfText } from '../src/lib/pdf';
import { drawPlan, type PlanPage } from '../src/lib/planPdf';
import type { Course } from '../src/lib/types';

const courses: Course[] = JSON.parse(readFileSync('public/data/courses.json', 'utf8')).courses;

describe('the PDF', () => {
  const line = (code: string, title = 'A course') => ({ code, title, credits: '4', counts: 'Computer Science, Gen Ed (Basic Math Skills)' });
  const page: PlanPage = {
    programs: ['Computer Science (BS)'], made: 'December 31, 2026', credits: '120',
    completed: { credits: '4 credits', courses: [line('CICS 110', 'Foundations of Programming')] },
    semesters: [
      ...Array.from({ length: 9 }, (_, i) => ({ name: `Fall ${2027 + i}`, credits: '20 credits', courses: Array.from({ length: 5 }, (_, j) => line(`MATH ${100 + i * 10 + j}`, 'A long title that will need to wrap onto a second line of the page \u2019cause it is long')) })),
      { name: 'Spring 2040', credits: '0 credits', courses: [] },
    ],
    open: ['Gen Ed: Historical Studies'], warnings: ['Fall 2027: MATH 104 needs MATH 101 first'],
  };
  it('has every course, in order, and skips empty semesters', async () => {
    const doc = drawPlan(new jsPDF({ unit: 'pt', format: 'letter' }), page);
    const text = await pdfText(pdfjs, new Uint8Array(doc.output('arraybuffer')));
    const at = ['My UMass course plan', 'Computer Science (BS)', 'CICS 110', ...page.semesters.flatMap((s) => (s.courses.length ? [s.name, ...s.courses.map((c) => c.code)] : [])), 'Historical Studies', 'needs MATH 101 first'].map((t) => text.indexOf(t));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect(text).not.toContain('Spring 2040');
    expect(text).toContain('\u2019cause');
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(text).toContain(`${doc.getNumberOfPages()} of ${doc.getNumberOfPages()}`);
  });
});

describe('the full course list', () => {
  it('sorts by each column in both directions without losing courses', () => {
    for (const key of ['code', 'title', 'level', 'credits', 'offered'] as const)
      for (const down of [false, true]) expect(sortCourses(courses, key, down)).toHaveLength(courses.length);
    expect(sortCourses(courses, 'code').slice(0, 2).map((c) => c.code)).toEqual(['ACCOUNTG 221', 'ACCOUNTG 222']);
    const credits = sortCourses(courses, 'credits', true).map((c) => c.credits[0]);
    expect(credits).toEqual([...credits].sort((a, b) => b - a));
  });
  it('puts courses with no title or season last in both directions', () => {
    for (const down of [false, true]) {
      expect(sortCourses(courses, 'title', down).at(-1)!.untitled).toBe(true);
      expect(whenOffered(sortCourses(courses, 'offered', down).at(-1)!)).toBe('');
      expect(whenOffered(sortCourses(courses, 'offered', down)[0])).not.toBe('');
    }
  });
  it('filters by code or title', () => {
    expect(filterByText(courses, 'compsci 311').map((c) => c.code)).toContain('COMPSCI 311');
    expect(filterByText(courses, 'cs311')).toEqual([]);
    expect(filterByText(courses, 'machine learning').every((c) => /machine/i.test(c.title) && /learning/i.test(c.title))).toBe(true);
    expect(filterByText(courses, '  ')).toHaveLength(courses.length);
  });
});
