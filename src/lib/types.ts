export interface Course {
  code: string;
  title: string;
  /** The guide requires the course by code but never gives its title. */
  untitled?: boolean;
  credits: [number, number];
  genEd?: string[];
  /** Seasons the catalog says it usually runs. */
  terms?: string[];
  /** Specific terms a published schedule lists it in. */
  offered?: string[];
  url: string;
  description?: string;
  instructor?: string;
  prereq?: string;
  /** AND of ORs: every group needs one course from it. */
  prereqGroups?: string[][];
}

export interface CatalogData {
  edition: string;
  built: string;
  genEd: Record<string, string>;
  subjects: Record<string, string>;
  courses: Course[];
}

/** One line of the official text. `c` holds [start, end, course code] for each course named in it. */
export interface PageLine {
  t: string;
  h?: 1;
  c?: [number, number, string][];
}

/** Take `need` courses from a list, or from any course in some subjects and number range. */
export interface CourseRule {
  label?: string;
  need: number;
  of?: string[];
  any?: string[];
  min?: number;
  max?: number;
}

export type Rule = CourseRule | { note: string };

export interface Section {
  title: string;
  /** Indexes of the options this section applies to. Missing means everyone. */
  only?: number[];
  rules: Rule[];
}

export interface Program {
  id: string;
  name: string;
  kind: 'Major' | 'Minor' | 'Associate';
  /** Majors and associate degrees only. */
  school?: string;
  /** Other names people search for. */
  terms: string[];
  subject: string | null;
  page: string;
  url: string;
  /** Degree or concentration choices, such as 'BS' and 'BA'. */
  options?: string[];
  sections: Section[];
}

/** A program the student picked, with the option they chose. */
export interface Choice {
  id: string;
  option: number;
}

export interface Goals {
  interests: string[];
  start: string;
  finish: string;
  maxCredits: number;
}

export interface VectorData {
  dims: number;
  words: string[];
  wordVectors: string;
  courseVectors: string;
}

export const subjectOf = (code: string) => code.slice(0, code.lastIndexOf(' '));
export const numberOf = (code: string) => Number(code.slice(code.lastIndexOf(' ') + 1).slice(0, 3));
export const levelOf = (code: string) => Math.floor(numberOf(code) / 100) * 100;
/** The code without the H that marks an honors version. */
export const plain = (code: string) => code.replace(/(\d{3})H$/, '$1');
