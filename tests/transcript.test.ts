import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { pdfText } from '../src/lib/pdf';
import { readTranscript } from '../src/lib/transcript';
import type { Course } from '../src/lib/types';

const courses: Course[] = JSON.parse(readFileSync('public/data/courses.json', 'utf8')).courses;
const known = new Map(courses.map((c) => [c.code, c]));
const read = (text: string) => readTranscript(text, known);
const list = (text: string) => read(text).courses.map((c) => `${c.code} ${c.outcome}`);

describe('reading a transcript', () => {
  it('reads a PDF from start to finish', async () => {
    const text = await pdfText(pdfjs, new Uint8Array(readFileSync('tests/fixtures/sample-transcript.pdf')));
    const { courses: found, unknown } = read(text);
    expect(found.map((c) => [c.code, c.outcome, c.grade])).toEqual([
      ['ENGLWRIT 112', 'passed', 'T'],
      ['ECON 103', 'passed', 'A-'],
      ['CICS 110', 'passed', 'B+'],
      ['CHEM 111', 'no credit', 'W'],
      ['MATH 132', 'passed', 'C'],
      ['COMPSCI 187', 'passed', 'B'],
      ['CICS 160', 'in progress', undefined],
    ]);
    expect(unknown).toEqual(['M&I-ENG 999']);
  });
  it('reads a plain list of codes in any style', () =>
    expect(list('cics110, E&C-ENG 361; MATH-131 and Intro ECON 103')).toEqual(
      ['CICS 110 passed', 'E&C-ENG 361 passed', 'MATH 131 passed', 'ECON 103 passed']));
  it('reads a pasted list with grades at the end', () =>
    expect(list('ECON 103 Intro Micro A-\nCHEM 111 General Chemistry W\nMATH 131 Calculus I F')).toEqual(
      ['ECON 103 passed', 'CHEM 111 no credit', 'MATH 131 no credit']));
  it('does not mistake a letter in the title for a grade', () => {
    expect(read('COMPSCI 198C Intro to C 1.000 1.000 B 3.000').courses[0].grade).toBe('B');
    expect(list('COMPSCI 198C Intro to C 1.000 0.000 0.000')).toEqual(['COMPSCI 198C in progress']);
  });
  it('lets the last finished attempt decide', () => {
    expect(list('MATH 131 Calc 4.000 0.000 F 0.000\nMATH 131 Calc 4.000 4.000 B 12.000')).toEqual(['MATH 131 passed']);
    expect(list('MATH 131 Calc 4.000 4.000 C- 6.800\nMATH 131 Calc 4.000 0.000 F 0.000')).toEqual(['MATH 131 no credit']);
    expect(list('MATH 131 Calc 4.000 4.000 C- 6.800\nMATH 131 Calc 4.000 0.000 0.000')).toEqual(['MATH 131 passed']);
  });
  it('handles two columns on one line', () =>
    expect(list('ECON 103 Micro 4.000 4.000 A 16.000 CHEM 111 Chem 4.000 0.000 W 0.000')).toEqual(['ECON 103 passed', 'CHEM 111 no credit']));
  it('matches honors sections and ignores dates and numbers', () => {
    expect(list('CICS 110H Programming 4.000 4.000 A 16.000')).toEqual(['CICS 110 passed']);
    expect(read('Fall 2025\nPage 101 of 200\nTerm GPA 3.500 120.000')).toEqual({ courses: [], unknown: [] });
  });
});
