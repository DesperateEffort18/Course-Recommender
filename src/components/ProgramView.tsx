import type { ReactNode } from 'react';
import type { Course, Program, ProgramLine } from '../lib/types';

interface Props {
  program: Program | undefined;
  byCode: Map<string, Course>;
  taken: Set<string>;
  planned: Map<string, string>;
  onToggleTaken: (code: string) => void;
}

/** A requirement line with each course code turned into a button that marks it taken. */
function Line({ line, byCode, taken, planned, onToggleTaken }: { line: ProgramLine } & Omit<Props, 'program'>) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const [start, end, code] of line.c ?? []) {
    if (start < at) continue;
    out.push(line.t.slice(at, start));
    const state = taken.has(code) ? 'taken' : planned.has(code) ? 'planned' : '';
    out.push(
      <button
        key={start}
        className={`ref ${state}`}
        aria-pressed={taken.has(code)}
        title={`${code}: ${byCode.get(code)?.title}${planned.has(code) ? ` (planned for ${planned.get(code)})` : ''}`}
        onClick={() => onToggleTaken(code)}
      >
        {line.t.slice(start, end)}
      </button>,
    );
    at = end;
  }
  out.push(line.t.slice(at));
  return <>{out}</>;
}

export function ProgramView({ program, ...rest }: Props) {
  if (!program)
    return (
      <div className="empty">
        <h2>Choose a program to see its requirements</h2>
        <p>Pick a major, minor or associate program at the top of the page. Its requirements appear here with every course you can mark off.</p>
      </div>
    );
  const done = program.courses.filter((c) => rest.taken.has(c)).length;
  const planned = program.courses.filter((c) => !rest.taken.has(c) && rest.planned.has(c)).length;
  return (
    <article className="program">
      <header>
        <h2>{program.name} <span>{program.kind}</span></h2>
        <p>
          {program.courses.length > 0
            ? `Select a course to mark it taken. Of the ${program.courses.length} courses named here you've taken ${done} and planned ${planned}. Most programs need only some of them.`
            : 'The guide describes this program without naming specific courses.'}{' '}
          <a href={program.url} target="_blank" rel="noreferrer">Official page</a>
        </p>
      </header>
      {program.lines.map((line, i) =>
        line.h ? <h3 key={i}>{line.t}</h3> : <p key={i} className={line.c ? 'has-refs' : ''}><Line line={line} {...rest} /></p>,
      )}
    </article>
  );
}
