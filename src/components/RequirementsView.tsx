import { ChevronRight, Layers2, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { programName } from '../lib/explain';
import { showCredits } from '../lib/plan';
import { IN_MAJOR, progress, type ProgramStatus, type Row } from '../lib/requirements';
import type { Course, PageLine } from '../lib/types';
import { load } from '../lib/usePlanner';
import { Badge, Bone, Button, cn, Code, Ring } from './ui';

interface Props {
  statuses: ProgramStatus[];
  wholeDegree: boolean;
  genEd: Row[];
  byCode: Map<string, Course>;
  taken: Set<string>;
  planned: Map<string, string>;
  /** The program to scroll to when this opens. */
  focus: string;
  onToggleTaken: (code: string) => void;
  onOpen: (code: string) => void;
  onFind: (row: Row) => void;
  onProfile: () => void;
}
type LineProps = Pick<Props, 'byCode' | 'taken' | 'planned' | 'onToggleTaken' | 'onOpen'>;

let pages: Promise<Record<string, PageLine[]>> | undefined;
const loadPages = () => (pages ??= load<Record<string, PageLine[]>>('pages').catch((e) => { pages = undefined; throw e; }));

const Summary = ({ children }: { children: React.ReactNode }) => (
  <summary className="flex w-fit list-none items-center gap-1 text-[12.5px] font-medium text-accent-ink [&::-webkit-details-marker]:hidden">
    <ChevronRight size={13} className="transition-transform [[open]>summary>&]:rotate-90" />{children}
  </summary>
);

function OfficialText({ page, url }: { page: string; url: string }) {
  const [lines, setLines] = useState<PageLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const open = () => {
    setFailed(false);
    loadPages().then((p) => setLines(p[page] ?? []), () => setFailed(true));
  };
  return (
    <details className="official border-t border-line px-5 py-4" onToggle={(e) => e.currentTarget.open && !lines && open()}>
      <Summary>Official wording</Summary>
      <div className="mt-3 grid gap-2 text-[13px] text-soft">
        <p><a href={url} target="_blank" rel="noreferrer">Open this page in the UMass guide</a></p>
        {failed && <p>The text didn't load. Close and reopen this section to try again.</p>}
        {!lines && !failed && <><Bone className="h-4 w-3/4" /><Bone className="h-4 w-1/2" /></>}
        {lines?.map((line, i) => (line.h ? <h4 key={i} className="mt-2 font-semibold text-ink">{line.t}</h4> : <p key={i}>{line.t}</p>))}
      </div>
    </details>
  );
}

function CourseLine({ code, also, ...p }: { code: string; also: string[] } & LineProps) {
  const course = p.byCode.get(code);
  const taken = p.taken.has(code);
  const semester = p.planned.get(code);
  return (
    <li className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg px-2 py-1.5 transition-colors hover:bg-sunken">
      <input type="checkbox" checked={taken} onChange={() => p.onToggleTaken(code)} aria-label={`I took ${code}`} className="size-4 shrink-0 accent-ok" />
      <button onClick={() => p.onOpen(code)} className="flex min-w-0 flex-1 basis-52 items-baseline gap-2.5 text-left hover:text-accent-ink">
        <Code className="shrink-0">{code}</Code>
        <span className="min-w-0 text-[13px]">{course?.title} <span className="font-mono text-[11px] text-faint">{course && `${showCredits(course.credits)} cr`}</span></span>
      </button>
      <span className="ml-6.5 flex flex-wrap gap-1 sm:ml-0">
        {also.length > 0 && <Badge icon={<Layers2 size={11} />} title={`Also counts for ${also.join(', ')}`}>Also {also[0]}{also.length > 1 && ` +${also.length - 1}`}</Badge>}
        {taken ? <Badge tone="ok">Taken</Badge> : semester && <Badge>{semester}</Badge>}
      </span>
    </li>
  );
}

function Requirement({ row, also, onFind, ...p }: { row: Row; also: (code: string) => string[]; onFind: Props['onFind'] } & LineProps) {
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
  const lines = (codes: string[]) => <ul>{codes.map((c) => <CourseLine key={c} code={c} also={also(c)} {...p} />)}</ul>;
  return (
    <li className="mt-2 rounded-lg border border-line p-2">
      <p className="flex items-start justify-between gap-3 px-2 py-1 text-[13px] font-medium">
        <span>{row.label}</span>
        <Badge tone={!left ? 'ok' : inMajor ? 'plain' : 'warn'}>
          {!left ? 'Covered' : inMajor ? 'Usually part of your major' : row.need === 1 ? 'Choose 1' : `Choose ${left}${left < row.need ? ' more' : ''}`}
        </Badge>
      </p>
      {row.filled.length > 0 && lines(row.filled)}
      {left > 0 && others.length > 0 && others.length <= 4 && lines(others)}
      {others.length > 0 && (left === 0 || others.length > 4) && (
        <details className="px-2 py-1">
          <Summary>{left ? `See ${others.length} options` : `${others.length} other ${others.length === 1 ? 'option' : 'options'}`}</Summary>
          <div className="-mx-2 mt-1">{lines(others)}</div>
        </details>
      )}
      {left > 0 && !inMajor && (!list || list.length > 4) && <Button look="ghost" icon={<Search size={13} />} className="!px-2 !text-accent-ink" onClick={() => onFind(row)}>Find a course that fits</Button>}
    </li>
  );
}

export function RequirementsView({ statuses, wholeDegree, genEd, focus, onProfile, ...rest }: Props) {
  useEffect(() => { if (focus) document.getElementById(`program-${focus}`)?.scrollIntoView({ block: 'start' }); }, [focus]);
  const isTaken = (c: string) => rest.taken.has(c);
  const also = (programId: string) => (code: string) => [
    ...statuses.filter((s) => s.program.id !== programId && s.rows.some((r) => r.filled.includes(code))).map((s) => programName(s.program)),
    ...(programId !== 'gen' ? genEd.filter((r) => r.filled.includes(code)).map((r) => `${r.label} Gen Ed`) : []),
  ];
  const head = (rows: Row[], name: string, detail?: string) => {
    const [filled, need] = progress(rows);
    const [taken] = progress(rows, isTaken);
    return (
      <header className="flex items-center gap-3.5 px-5 py-4">
        {need > 0 && <Ring taken={taken} filled={filled} need={need} size={48} label={`${taken} of ${need} done, ${filled - taken} planned`} />}
        <div>
          <h2 className="text-[15px] leading-snug font-semibold tracking-tight">{name}</h2>
          <p className="text-[12.5px] text-soft">{[detail, need > 0 && `${taken} of ${need} done, ${filled - taken} planned`].filter(Boolean).join('. ')}</p>
        </div>
      </header>
    );
  };
  const box = 'scroll-mt-4 overflow-hidden rounded-xl border border-line bg-surface';
  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-4 pb-10">
      {!statuses.length && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-tint-line bg-tint px-5 py-4">
          <p className="flex-1 basis-64"><b className="font-semibold">Add a major or minor to see what it requires.</b> Until then, these are the Gen Eds every UMass student needs.</p>
          <Button look="primary" onClick={onProfile}>Pick my programs</Button>
        </div>
      )}
      <p className="text-soft">Check off courses as you take them. {statuses.length > 1 && 'Programs can limit how many courses count twice, so ask your advisor about overlaps.'}</p>
      {statuses.map((s) => {
        const sections = [...new Set([...s.rows.map((r) => r.section), ...s.notes.map((n) => n.section)])];
        return (
          <article key={s.program.id} id={`program-${s.program.id}`} className={box}>
            {head(s.rows, programName(s.program), s.program.options?.[s.option])}
            {sections.map((title) => (
              <section key={title} className="border-t border-line px-3 py-4">
                <h3 className="mb-1.5 px-2 text-[13px] font-semibold">{title}</h3>
                <ul>{s.rows.filter((r) => r.section === title).map((row) => <Requirement key={row.key} row={row} also={also(s.program.id)} {...rest} />)}</ul>
                {s.notes.filter((n) => n.section === title).map((n) => <p key={n.text} className="mx-2 mt-2 text-[12.5px] text-soft"><b className="font-medium text-ink">Check with your advisor:</b> {n.text}</p>)}
              </section>
            ))}
            <OfficialText page={s.program.page} url={s.program.url} />
          </article>
        );
      })}
      {wholeDegree && (
        <article id="program-gen" className={cn(box, 'pb-4')}>
          {head(genEd, 'General Education', 'One course can cover several of these')}
          <section className="border-t border-line px-3 pt-2 pb-3">
            <ul>{genEd.map((row) => <Requirement key={row.key} row={row} also={also('gen')} {...rest} />)}</ul>
          </section>
          <p className="px-5 text-[12.5px] text-soft"><b className="font-medium text-ink">Check with your advisor:</b> Social World needs 16 credits, science needs 8, and some majors have their own Gen Ed rules. <a href="https://catalog.umass.edu/undergradguide/2026-2027/Page26884.html" target="_blank" rel="noreferrer">Official Gen Ed rules</a></p>
        </article>
      )}
    </div>
  );
}
