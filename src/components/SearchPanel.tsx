import { useDraggable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Layers2, ListFilter, Plus, Search, Target, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { filterByText } from '../lib/catalog';
import { bucketsFor, doubleCounts } from '../lib/overlap';
import { showCredits } from '../lib/plan';
import type { ProgramStatus, Row } from '../lib/requirements';
import type { CourseSearch, Filters, Match, Result } from '../lib/search';
import type { CatalogData, Choice, Course, Program } from '../lib/types';
import { Badge, Button, CloseButton, cn, Code, ResultBones } from './ui';

const LEVELS = [100, 200, 300, 400, 500];
const STARTERS = ['Machine learning and optimization', 'Climate change', 'Starting a business', 'How the brain works', 'Criminal justice'];
const PAGE = 15;

interface Props {
  data: CatalogData;
  byCode: Map<string, Course>;
  search: CourseSearch;
  vectorsReady: boolean;
  query: string;
  setQuery: (query: string) => void;
  filters: Filters;
  setFilters: (filters: Filters) => void;
  interests: string[];
  taken: Set<string>;
  planned: Map<string, string>;
  listedIn: Map<string, string[]>;
  subjects: Set<string>;
  semesters: string[];
  choices: Choice[];
  programs: Map<string, Program>;
  matched: { statuses: ProgramStatus[]; genEd: Row[] };
  /** The semester new courses go to, when the student started from a column. */
  target: string;
  onTarget: (semester: string) => void;
  onAdd: (code: string, semester: string) => void;
  onOpen: (code: string) => void;
  onClose: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

const percent = (n: number) => `${Math.round(100 * Math.min(1, n))}`;

function Meter({ name, hint, value }: { name: string; hint: string; value?: number }) {
  return (
    <div>
      <p className="flex justify-between"><span>{name} <span className="text-faint">{hint}</span></span><span className="font-mono">{value === undefined ? 'Loading' : value.toFixed(2)}</span></p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
        <motion.div className="h-full rounded-full bg-accent-ink" initial={{ width: 0 }} animate={{ width: `${percent(value ?? 0)}%` }} transition={{ duration: 0.3 }} />
      </div>
    </div>
  );
}

function why(result: Result): string {
  if (result.matched.length) return `The title mentions ${result.matched.slice(0, 3).join(', ')}.`;
  return result.related ? `\u201c${result.related.title}\u201d is close in meaning to \u201c${result.related.query}\u201d.` : 'The description or subject is close to your search.';
}

function Breakdown({ match, result }: { match: Match; result: Result }) {
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.16 }} className="overflow-hidden">
      <div className="mt-2.5 grid gap-2 rounded-lg bg-sunken p-2.5 text-[12px]">
        <Meter name="Keywords" hint="BM25" value={match.keyword} />
        <Meter name="Meaning" hint="word vectors" value={match.meaning} />
        <p className="text-soft">{why(result)} The match is the average of the two.{result.inProgram && ' It\u2019s listed a little higher because your programs name it.'}{result.early && ' It\u2019s listed a little lower because you haven\u2019t finished its prerequisites.'}</p>
      </div>
    </motion.div>
  );
}

function ResultCard({ result, active, doubles, plannedIn, semesters, target, programNames, genEdNames, onAdd, onOpen }: {
  result: Result; active: boolean; doubles: string[]; plannedIn?: string; semesters: string[]; target: string;
  programNames?: string[]; genEdNames: Record<string, string>; onAdd: Props['onAdd']; onOpen: Props['onOpen'];
}) {
  const { course, match } = result;
  const [open, setOpen] = useState(false);
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `find:${course.code}`, data: { code: course.code, from: plannedIn } });
  const when = course.terms?.length === 1 ? `Usually ${course.terms[0].toLowerCase()}` : undefined;
  return (
    <li ref={setNodeRef} {...listeners} onKeyDown={undefined} className={cn('cursor-grab touch-manipulation rounded-xl border bg-surface p-3 transition-colors', active ? 'border-accent-ink' : 'border-line hover:border-faint/50', isDragging && 'opacity-40')}>
      <div className="flex items-center gap-2">
        <Code>{course.code}</Code>
        <span className="font-mono text-[11px] text-faint">{showCredits(course.credits)} cr</span>
        {match && (
          <button
            aria-expanded={open} aria-label={`${percent(match.score)}% match. Show why`} onClick={() => setOpen(!open)}
            className="ml-auto inline-flex items-center gap-1 rounded-full border border-tint-line bg-tint py-0.5 pr-1.5 pl-2 font-mono text-[11px] font-semibold text-accent-ink"
          >
            {percent(match.score)}% <ChevronDown size={12} className={cn('transition-transform', open && 'rotate-180')} />
          </button>
        )}
      </div>
      <button onClick={() => onOpen(course.code)} className="mt-1 block w-full text-left text-[13.5px] leading-snug font-medium text-pretty hover:text-accent-ink">{course.title}</button>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {doubles.length > 0 && <Badge tone="ok" icon={<Layers2 size={11} />} title={`Counts for ${doubles.join(' and ')}`}>Double-count</Badge>}
        {!doubles.length && programNames?.map((p) => <Badge key={p}>{p}</Badge>)}
        {course.genEd?.map((g) => <Badge key={g} title={`Counts for the ${g} Gen Ed`}>{genEdNames[g]}</Badge>)}
        {when && <Badge tone="warn">{when}</Badge>}
      </div>
      {doubles.length > 0 && <p className="mt-1.5 text-[12px] text-ok">Counts for {doubles.join(' and ')}</p>}
      <AnimatePresence>{open && match && <Breakdown match={match} result={result} />}</AnimatePresence>
      <div className="mt-2.5">
        {plannedIn ? <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ok"><Check size={14} /> In {plannedIn}</p>
          : target ? <Button icon={<Plus size={14} />} className="w-full" onClick={() => onAdd(course.code, target)}>Add to {target}</Button>
          : (
            <select aria-label={`Add ${course.code} to a semester`} value="" onChange={(e) => onAdd(course.code, e.target.value)} className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-[13px] font-medium">
              <option value="">Add to a semester</option>
              {semesters.map((s) => <option key={s}>{s}</option>)}
            </select>
          )}
      </div>
    </li>
  );
}

export function SearchPanel(props: Props) {
  const { data, byCode, search, vectorsReady, query, setQuery, filters, setFilters, interests, taken, planned, listedIn, subjects, semesters, choices, programs, matched, target, onTarget, onAdd, onOpen, onClose, inputRef } = props;
  const [settled, setSettled] = useState(query);
  const [shown, setShown] = useState(PAGE);
  const [active, setActive] = useState(-1);
  const [filtering, setFiltering] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // Ranking every course takes a moment, so wait for a short pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), 140);
    return () => clearTimeout(timer);
  }, [query]);
  const typed = settled.trim();
  const pending = query.trim() !== typed;
  // With nothing typed, recommend from the student's interests.
  const asking = typed || (filters.requirement ? '' : interests.join(','));
  const results = useMemo(
    () => search.search(asking, { taken, program: new Set(listedIn.keys()), subjects, filters }, 120),
    [search, vectorsReady, asking, taken, listedIn, subjects, filters],
  );
  useEffect(() => { setShown(PAGE); setActive(-1); }, [asking, filters]);

  const codes = useMemo(() => [...taken, ...planned.keys()], [taken, planned]);
  // Results leave out completed courses, so say so when one is what the student typed.
  const done = useMemo(() => (typed.length > 2 ? filterByText([...taken].flatMap((c) => byCode.get(c) ?? []), typed).slice(0, 4) : []), [typed, taken, byCode]);
  const visible = results.slice(0, shown);
  const doubles = useMemo(
    () => new Map(visible.map((r) => [r.course.code, choices.length > 1 ? doubleCounts(bucketsFor(r.course.code, codes, choices, programs, byCode, matched)) : []])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results, shown, codes, choices, programs, byCode, matched],
  );
  const terms = useMemo(
    () => [...new Set(data.courses.flatMap((c) => c.offered ?? []))].filter((t) => data.courses.filter((c) => c.offered?.includes(t)).length > 150),
    [data],
  );
  const patch = (change: Partial<Filters>) => setFilters({ ...filters, ...change });
  const flip = <T,>(items: T[] = [], item: T) => (items.includes(item) ? items.filter((x) => x !== item) : [...items, item]);
  const count = [filters.subject, filters.term, filters.credits, filters.readyOnly, filters.levels?.length, filters.genEd?.length].filter(Boolean).length;
  const chip = (on: boolean) => cn('rounded-md border px-2 py-1 font-mono text-[11.5px] font-medium transition-colors', on ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-soft hover:text-ink');

  const step = (to: number) => {
    const next = Math.max(-1, Math.min(visible.length - 1, to));
    setActive(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-line p-3">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
            <input
              ref={inputRef} type="search" aria-label="Search courses" value={query} placeholder="Describe what you want to learn" className="field !pl-9 [&::-webkit-search-cancel-button]:hidden"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') step(active + 1);
                else if (e.key === 'ArrowUp') step(active - 1);
                else if (e.key === 'Enter' && visible[Math.max(0, active)]) onOpen(visible[Math.max(0, active)].course.code);
                else if (e.key === 'Escape' && query) { setQuery(''); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }
                else return;
                e.preventDefault();
              }}
            />
          </div>
          <Button look={filtering || count ? 'outline' : 'ghost'} icon={<ListFilter size={15} />} aria-expanded={filtering} aria-label={count ? `Filters, ${count} on` : 'Filters'} onClick={() => setFiltering(!filtering)}>{count || null}</Button>
          <CloseButton onClick={onClose} label="Close course search" />
        </div>
        <AnimatePresence initial={false}>
          {filtering && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
              <div className="grid gap-2.5 pt-3 text-[12.5px]">
                <select aria-label="Subject" value={filters.subject ?? ''} onChange={(e) => patch({ subject: e.target.value || undefined })} className="field !py-1.5">
                  <option value="">All {Object.keys(data.subjects).length} subjects</option>
                  {Object.entries(data.subjects).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select aria-label="Semester offered" value={filters.term ?? ''} onChange={(e) => patch({ term: e.target.value || undefined })} className="field !py-1.5">
                    <option value="">Any semester</option>
                    <option value="Fall">Usually fall</option>
                    <option value="Spring">Usually spring</option>
                    {terms.map((t) => <option key={t} value={t}>Listed for {t}</option>)}
                  </select>
                  <select aria-label="Credits" value={filters.credits ?? ''} onChange={(e) => patch({ credits: Number(e.target.value) || undefined })} className="field !py-1.5">
                    <option value="">Any credits</option>
                    {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'credit' : 'credits'}</option>)}
                  </select>
                </div>
                <fieldset><legend className="mb-1 font-medium">Level</legend><div className="flex flex-wrap gap-1">
                  {LEVELS.map((l) => <button key={l} aria-pressed={!!filters.levels?.includes(l)} className={chip(!!filters.levels?.includes(l))} onClick={() => patch({ levels: flip(filters.levels, l) })}>{l}</button>)}
                </div></fieldset>
                <fieldset><legend className="mb-1 font-medium">Gen Ed</legend><div className="flex flex-wrap gap-1">
                  {Object.entries(data.genEd).map(([g, name]) => (
                    <button key={g} title={name} aria-label={`${g}, ${name}`} aria-pressed={!!filters.genEd?.includes(g)} className={cn(chip(!!filters.genEd?.includes(g)), '!font-sans')} onClick={() => patch({ genEd: flip(filters.genEd, g) })}>{name}</button>
                  ))}
                </div></fieldset>
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 accent-accent" checked={!!filters.readyOnly} onChange={(e) => patch({ readyOnly: e.target.checked })} /> Hide courses whose listed prerequisites I haven't taken</label>
                {count > 0 && <Button look="link" className="justify-self-start" onClick={() => setFilters({ requirement: filters.requirement })}>Clear filters</Button>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {(target || filters.requirement) && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {target && <button className="inline-flex items-center gap-1 rounded-md bg-tint px-2 py-1 text-[12px] font-medium text-accent-ink" aria-label={`Stop adding to ${target}`} onClick={() => onTarget('')}><Target size={12} /> Adding to {target} <X size={12} /></button>}
            {filters.requirement && <button className="inline-flex max-w-full items-center gap-1 rounded-md bg-tint px-2 py-1 text-left text-[12px] font-medium text-accent-ink" aria-label={`Stop filtering by ${filters.requirement.label}`} onClick={() => patch({ requirement: undefined })}><span className="truncate">Counts for {filters.requirement.label}</span> <X size={12} className="shrink-0" /></button>}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {!query.trim() && !filters.requirement && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {STARTERS.map((s) => <button key={s} className="rounded-full border border-line px-2.5 py-1 text-[12px] text-soft transition-colors hover:border-faint hover:text-ink" onClick={() => setQuery(s)}>{s}</button>)}
          </div>
        )}
        {done.length > 0 && (
          <p className="mb-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-soft">Already completed:
            {done.map((c) => <button key={c.code} onClick={() => onOpen(c.code)} title={c.title} className="rounded-md border border-ok-line bg-ok-soft px-1.5 py-0.5 text-ok hover:border-ok"><Code className="!text-[11.5px]">{c.code}</Code></button>)}
          </p>
        )}
        <p role="status" className="mb-2 text-[12px] font-medium text-faint">
          {pending ? 'Searching' : !results.length ? 'No courses match'
            : typed ? `Best matches for \u201c${typed}\u201d`
            : filters.requirement ? 'Courses that count for this requirement'
            : interests.length ? 'Recommended from your interests'
            : listedIn.size ? 'Courses named in your requirements' : `Browsing ${data.courses.length.toLocaleString()} courses`}
          {!pending && !vectorsReady && asking && ' (by keyword, meaning is still loading)'}
        </p>
        {!pending && !results.length && <p className="text-soft">{count ? 'Try clearing a filter.' : 'Try a broader word, or a course code such as ECON 103.'}</p>}
        {pending ? <ResultBones /> : (
          <ul ref={list} className="grid gap-2">
            {visible.map((r, i) => (
              <ResultCard
                key={r.course.code} result={typed || interests.length ? r : { ...r, match: undefined }} active={i === active} doubles={doubles.get(r.course.code) ?? []}
                plannedIn={planned.get(r.course.code)} semesters={semesters} target={target} programNames={listedIn.get(r.course.code)} genEdNames={data.genEd}
                onAdd={onAdd} onOpen={onOpen}
              />
            ))}
          </ul>
        )}
        {!pending && shown < results.length && <Button className="mt-3 w-full" onClick={() => setShown(shown + PAGE)}>Show more</Button>}
      </div>
    </div>
  );
}
