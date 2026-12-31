import { useState } from 'react';
import { programName } from '../lib/explain';
import { IN_MAJOR, isOpen, progress, type ProgramStatus, type Row } from '../lib/requirements';
import { showCredits } from '../lib/plan';
import type { Course, PageLine } from '../lib/types';
import { Progress } from './Progress';

interface Props {
  statuses: ProgramStatus[];
  genEd: Row[];
  byCode: Map<string, Course>;
  taken: Set<string>;
  planned: Map<string, string>;
  onToggleTaken: (code: string) => void;
  onFind: (row: Row) => void;
  onProfile: () => void;
}

let pages: Promise<Record<string, PageLine[]>> | undefined;
const loadPages = () => (pages ??= fetch('./data/pages.json').then((r) => {
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}).catch((e) => { pages = undefined; throw e; }));

function OfficialText({ page, url }: { page: string; url: string }) {
  const [lines, setLines] = useState<PageLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const open = () => {
    setFailed(false);
    loadPages().then((p) => setLines(p[page] ?? []), () => setFailed(true));
  };
  return (
    <details className="official" onToggle={(e) => e.currentTarget.open && !lines && open()}>
      <summary>Official wording</summary>
      <p><a href={url} target="_blank" rel="noreferrer">Open this page in the UMass guide</a></p>
      {failed && <p>The text didn't load. Close and reopen this section to try again.</p>}
      {lines?.map((line, i) => (line.h ? <h4 key={i}>{line.t}</h4> : <p key={i}>{line.t}</p>))}
    </details>
  );
}

function CourseLine({ code, also, ...p }: { code: string; also: string[] } & Pick<Props, 'byCode' | 'taken' | 'planned' | 'onToggleTaken'>) {
  const course = p.byCode.get(code);
  const taken = p.taken.has(code);
  const state = taken ? 'taken' : p.planned.has(code) ? 'planned' : '';
  return (
    <li className={`line ${state}`}>
      <label>
        <input type="checkbox" checked={taken} onChange={() => p.onToggleTaken(code)} aria-label={`I took ${code}`} />
        <span><b>{code}</b> {course?.title} <span className="muted">{course && `${showCredits(course.credits)} cr`}</span></span>
      </label>
      <span className="state">
        {taken ? 'Taken' : p.planned.has(code) ? `Planned for ${p.planned.get(code)}` : ''}
        {also.length > 0 && <em>Also counts for {also.join(', ')}</em>}
      </span>
    </li>
  );
}

function Requirement({ row, also, onFind, ...p }: { row: Row; also: (code: string) => string[]; onFind: Props['onFind'] } & Pick<Props, 'byCode' | 'taken' | 'planned' | 'onToggleTaken'>) {
  const list = 'need' in row.rule ? row.rule.of : undefined;
  // A course the student must take: no choice to describe.
  if (list?.length === row.need && !('gen' in row.rule))
    return (
      <>
        {list.map((code) => {
          const by = row.filled.find((f) => f === code || !list.includes(f)) ?? code;
          return <CourseLine key={code} code={by} also={also(by)} {...p} />;
        })}
      </>
    );
  const left = row.need - row.filled.length;
  const others = list?.filter((c) => !row.filled.includes(c)) ?? [];
  const inMajor = 'gen' in row.rule && IN_MAJOR.has(row.rule.gen[0]);
  return (
    <li className="choice">
      <p className="choice-head">
        <span>{row.label}</span>
        <span className={left ? 'left' : 'done'}>
          {!left ? 'Covered' : inMajor ? 'Usually part of your major' : row.need === 1 ? 'Choose 1' : `Choose ${left}${left < row.need ? ' more' : ''}`}
        </span>
      </p>
      {row.filled.length > 0 && <ul>{row.filled.map((c) => <CourseLine key={c} code={c} also={also(c)} {...p} />)}</ul>}
      {left > 0 && others.length > 0 && others.length <= 4 && <ul>{others.map((c) => <CourseLine key={c} code={c} also={[]} {...p} />)}</ul>}
      {others.length > 0 && (left === 0 || others.length > 4) && (
        <details>
          <summary>{left ? `See ${others.length} options` : `${others.length} other ${others.length === 1 ? 'option' : 'options'}`}</summary>
          <ul>{others.map((c) => <CourseLine key={c} code={c} also={[]} {...p} />)}</ul>
        </details>
      )}
      {left > 0 && !inMajor && (!list || list.length > 4) && <button className="link" onClick={() => onFind(row)}>Find a course that fits</button>}
    </li>
  );
}

export function RequirementsView({ statuses, genEd, onProfile, ...rest }: Props) {
  if (!statuses.length)
    return (
      <div className="empty">
        <h2>Pick a major or minor first</h2>
        <p>Everything each one requires will show up here.</p>
        <button className="primary" onClick={onProfile}>Go to my profile</button>
      </div>
    );
  const isTaken = (c: string) => rest.taken.has(c);
  const also = (programId: string) => (code: string) => [
    ...statuses.filter((s) => s.program.id !== programId && s.rows.some((r) => r.filled.includes(code))).map((s) => programName(s.program)),
    ...(programId !== 'gen' ? genEd.filter((r) => r.filled.includes(code)).map((r) => `${r.label} Gen Ed`) : []),
  ];
  const openCount = genEd.filter((r) => !isOpen(r)).length;

  return (
    <div className="requirements">
      <p className="lead">Check off courses as you take them. {statuses.length > 1 && 'Programs can limit how many courses count twice, so ask your advisor about overlaps.'}</p>
      {statuses.map((s) => {
        const [filled, need] = progress(s.rows);
        const [taken] = progress(s.rows, isTaken);
        const sections = [...new Set([...s.rows.map((r) => r.section), ...s.notes.map((n) => n.section)])];
        const option = s.program.options?.[s.option];
        return (
          <details key={s.program.id} className="card" open>
            <summary>
              <h2>{programName(s.program)}{option && <span>{option}</span>}</h2>
              {need > 0 && <Progress taken={taken} filled={filled} need={need} />}
            </summary>
            {sections.map((title) => (
              <section key={title}>
                <h3>{title}</h3>
                <ul>
                  {s.rows.filter((r) => r.section === title).map((row) => <Requirement key={row.key} row={row} also={also(s.program.id)} {...rest} />)}
                </ul>
                {s.notes.filter((n) => n.section === title).map((n) => <p key={n.text} className="note"><b>Check with your advisor:</b> {n.text}</p>)}
              </section>
            ))}
            <OfficialText page={s.program.page} url={s.program.url} />
          </details>
        );
      })}
      {statuses.some((s) => s.program.kind === 'Major') && (
        <details className="card" open>
          <summary>
            <h2>General Education</h2>
            <p>{openCount} of {genEd.length} covered. One course can cover several of these.</p>
          </summary>
          <section>
            <ul>{genEd.map((row) => <Requirement key={row.key} row={row} also={also('gen')} {...rest} />)}</ul>
            <p className="note"><b>Check with your advisor:</b> Social World needs 16 credits, science needs 8, and some majors have their own Gen Ed rules.</p>
          </section>
          <p><a href="https://catalog.umass.edu/undergradguide/2026-2027/Page26884.html" target="_blank" rel="noreferrer">Official Gen Ed rules</a></p>
        </details>
      )}
    </div>
  );
}

