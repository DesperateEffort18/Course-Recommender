import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { programName } from '../lib/explain';
import { IN_MAJOR, progress, type ProgramStatus, type Row } from '../lib/requirements';
import type { Course, PageLine } from '../lib/types';
import { load } from '../lib/usePlanner';
import { Badge, Bar, Bone, Button, cn, Code } from './ui';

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
  <summary className="flex w-fit list-none items-center gap-1 text-[12.5px] font-medium text-ink [&::-webkit-details-marker]:hidden">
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
    <details className="official border-t border-line px-6 py-4" onToggle={(e) => e.currentTarget.open && !lines && open()}>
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

function CourseLine({ code, ...p }: { code: string } & LineProps) {
  const course = p.byCode.get(code);
  const taken = p.taken.has(code);
  const semester = p.planned.get(code);
  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-sunken">
      <input type="checkbox" checked={taken} onChange={() => p.onToggleTaken(code)} aria-label={`I took ${code}`} className="size-4 shrink-0 accent-ink" />
      <button onClick={() => p.onOpen(code)} className="flex min-w-0 flex-1 items-baseline gap-3 text-left max-sm:flex-col max-sm:gap-0">
        <Code className="shrink-0">{code}</Code>
        <span className="max-w-full min-w-0 truncate text-[13px] text-soft">{course?.title}</span>
      </button>
      {taken ? <Badge>Taken</Badge> : semester && <Badge>{semester}</Badge>}
    </li>
  );
}

function Requirement({ row, onFind, ...p }: { row: Row; onFind: Props['onFind'] } & LineProps) {
  const list = 'need' in row.rule ? row.rule.of : undefined;
  // A course the student must take: no choice to describe.
  if (list?.length === row.need && !('gen' in row.rule))
    return (
      <>
        {list.map((code) => {
          const by = row.filled.find((f) => f === code || !list.includes(f)) ?? code;
          return <CourseLine key={code} code={by} {...p} />;
        })}
      </>
    );
  const left = row.need - row.filled.length;
  const others = list?.filter((c) => !row.filled.includes(c)) ?? [];
  const inMajor = 'gen' in row.rule && IN_MAJOR.has(row.rule.gen[0]);
  const lines = (codes: string[]) => <ul>{codes.map((c) => <CourseLine key={c} code={c} {...p} />)}</ul>;
  return (
    <li className="py-2">
      <p className="flex items-start justify-between gap-3 px-2 py-1 text-[13px] font-medium text-ink">
        <span>{row.label}</span>
        <Badge>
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
      {left > 0 && !inMajor && (!list || list.length > 4) && <Button look="ghost" icon={<Search size={13} />} className="!px-2 !text-ink" onClick={() => onFind(row)}>Find a course that fits</Button>}
    </li>
  );
}

export function RequirementsView({ statuses, wholeDegree, genEd, focus, onProfile, ...rest }: Props) {
  const [opened, setOpened] = useState<Set<string>>(new Set([focus || (statuses[0]?.program.id ?? 'gen')]));
  useEffect(() => {
    if (!focus) return;
    setOpened((old) => new Set([...old, focus]));
    setTimeout(() => document.getElementById(`program-${focus}`)?.scrollIntoView({ block: 'start' }), 0);
  }, [focus]);
  const toggle = (id: string) => setOpened((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const isTaken = (c: string) => rest.taken.has(c);
  /** One program, closed to a single line with its progress until it's opened. */
  const program = (id: string, rows: Row[], name: string, detail: string | undefined, body: ReactNode) => {
    const [filled, need] = progress(rows);
    const [taken] = progress(rows, isTaken);
    const open = opened.has(id);
    return (
      <article key={id} id={`program-${id}`} className="scroll-mt-4 rounded-xl border border-line bg-surface">
        <h2>
          <button onClick={() => toggle(id)} aria-expanded={open} className="flex w-full items-center gap-4 rounded-xl px-6 py-5 text-left">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{name}</span>
              {detail && <span className="block text-[12.5px] text-soft">{detail}</span>}
              {need > 0 && <span className="mt-2.5 block"><Bar taken={taken} filled={filled} need={need} label={`${taken} of ${need} done, ${filled - taken} planned`} /></span>}
            </span>
            {need > 0 && <span className="font-mono text-[12px] text-soft" aria-hidden="true">{taken}/{need}</span>}
            <ChevronDown size={16} className={cn('shrink-0 text-soft transition-transform', open && 'rotate-180')} />
          </button>
        </h2>
        {open && body}
      </article>
    );
  };
  return (
    <div className="mx-auto grid max-w-2xl gap-4 px-6 pb-10">
      {!statuses.length && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface py-3 pr-3 pl-6">
          <p className="flex-1 basis-64 text-[13px] text-body">Add a major or minor to see what it requires. Every UMass student needs these Gen Eds.</p>
          <Button onClick={onProfile}>Pick my programs</Button>
        </div>
      )}
      <p className="text-[13px] text-soft">Check off courses as you take them. {statuses.length > 1 && 'Programs can limit how many courses count twice, so ask your advisor about overlaps.'}</p>
      {statuses.map((s) => {
        const sections = [...new Set([...s.rows.map((r) => r.section), ...s.notes.map((n) => n.section)])];
        return (
          program(s.program.id, s.rows, programName(s.program), s.program.options?.[s.option], <>
            {sections.map((title) => (
              <section key={title} className="border-t border-line px-4 py-5">
                <h3 className="mb-2 px-2 text-[13px] font-semibold">{title}</h3>
                <ul>{s.rows.filter((r) => r.section === title).map((row) => <Requirement key={row.key} row={row} {...rest} />)}</ul>
                {s.notes.filter((n) => n.section === title).map((n) => <p key={n.text} className="mx-2 mt-2 text-[12.5px] text-soft"><b className="font-medium text-ink">Check with your advisor:</b> {n.text}</p>)}
              </section>
            ))}
            <OfficialText page={s.program.page} url={s.program.url} />
          </>)
        );
      })}
      {wholeDegree && program('gen', genEd, 'General Education', 'One course can cover several of these', <div className="pb-6">
          <section className="border-t border-line px-4 pt-3 pb-3">
            <ul>{genEd.map((row) => <Requirement key={row.key} row={row} {...rest} />)}</ul>
          </section>
          <p className="px-6 text-[12.5px] text-soft"><b className="font-medium text-ink">Check with your advisor:</b> Social World needs 16 credits, science needs 8, and some majors have their own Gen Ed rules. <a href="https://catalog.umass.edu/undergradguide/2026-2027/Page26884.html" target="_blank" rel="noreferrer">Official Gen Ed rules</a></p>
        </div>)}
    </div>
  );
}
