export interface Course {
  code: string;
  title: string;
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

export interface ProgramLine {
  t: string;
  h?: 1;
  /** [start, end, course code] for each course named in the line. */
  c?: [number, number, string][];
}

export interface Program {
  id: string;
  name: string;
  kind: 'Major' | 'Minor' | 'Associate';
  subject: string | null;
  url: string;
  lines: ProgramLine[];
  courses: string[];
}

export interface VectorData {
  dims: number;
  words: string[];
  wordVectors: string;
  courseVectors: string;
}

export const subjectOf = (code: string) => code.slice(0, code.lastIndexOf(' '));
export const levelOf = (code: string) => Number(code.slice(code.lastIndexOf(' ') + 1)[0]) * 100;
