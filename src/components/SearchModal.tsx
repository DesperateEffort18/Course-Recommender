import { Check, ListFilter, Plus, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { filterByText } from '../lib/catalog';
import { showCredits } from '../lib/plan';
import type { CourseSearch, Filters, Result } from '../lib/search';
import type { CatalogData, Course } from '../lib/types';
import { Badge, Button, CloseButton, cn, Code, Expand, ResultBones } from './ui';

const LEVELS = [100, 200, 300, 400, 500];
const STARTERS = ['Climate change', 'Starting a business', 'How the brain works', 'Criminal justice'];
const PAGE = 12;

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
  /** The semester new courses go to. */
  target: string;
  onTarget: (semester: string) => void;
  onAdd: (code: string, semester: string) => void;
  /** Gets the search result too, so the drawer can explain the match. */
  onOpen: (code: string, result?: Result) => void;
  onClose: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

/** Find a course and add it, without leaving the plan. */
export function SearchModal(props: Props) {
  const { data, byCode, search, vectorsReady, query, setQuery, filters, setFilters, interests, taken, planned, listedIn, subjects, semesters, target, onTarget, onAdd, onOpen, onClose, inputRef } = props;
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
  const visible = results.slice(0, shown);

  // Results leave out completed courses, so say so when one is what the student typed.
  const done = useMemo(() => (typed.length > 2 ? filterByText([...taken].flatMap((c) => byCode.get(c) ?? []), typed).slice(0, 4) : []), [typed, taken, byCode]);
  const terms = useMemo(
    () => [...new Set(data.courses.flatMap((c) => c.offered ?? []))].filter((t) => data.courses.filter((c) => c.offered?.includes(t)).length > 150),
    [data],
  );
  const patch = (change: Partial<Filters>) => setFilters({ ...filters, ...change });
  const count = [filters.subject, filters.term, filters.credits, filters.readyOnly, filters.levels?.length, filters.genEd?.length].filter(Boolean).length;
  const open = (r: Result) => onOpen(r.course.code, asking ? r : undefined);
  const step = (to: number) => {
    const next = Math.max(-1, Math.min(visible.length - 1, to));
    setActive(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <>
      <div className="flex items-center gap-1 border-b border-line py-2 pr-2 pl-4">
        <Search size={16} className="shrink-0 text-soft" />
        <input
          ref={inputRef} type="search" aria-label="Search courses" value={query} placeholder="What do you want to learn?"
          className="h-10 min-w-0 flex-1 bg-transparent px-2 text-base !outline-none [&::-webkit-search-cancel-button]:hidden"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') step(active + 1);
            else if (e.key === 'ArrowUp') step(active - 1);
            else if (e.key === 'Enter' && visible[Math.max(0, active)]) open(visible[Math.max(0, active)]);
            else return;
            e.preventDefault();
          }}
        />
        <Button look="ghost" className={cn((filtering || count > 0) && 'bg-sunken !text-ink')} icon={<ListFilter size={16} />} aria-expanded={filtering} aria-label={count ? `Filters, ${count} on` : 'Filters'} onClick={() => setFiltering(!filtering)}>{count || null}</Button>
        <CloseButton onClick={onClose} label="Close course search" />
      </div>

      <Expand open={filtering}>
        <div className="grid grid-cols-2 gap-2 border-b border-line p-4 text-[13px]">
          <select aria-label="Subject" value={filters.subject ?? ''} onChange={(e) => patch({ subject: e.target.value || undefined })} className="field">
            <option value="">All subjects</option>
            {Object.entries(data.subjects).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <select aria-label="Gen Ed" value={filters.genEd?.[0] ?? ''} onChange={(e) => patch({ genEd: e.target.value ? [e.target.value] : undefined })} className="field">
            <option value="">Any Gen Ed</option>
            {Object.entries(data.genEd).map(([g, name]) => <option key={g} value={g}>{name}</option>)}
          </select>
          <select aria-label="Level" value={filters.levels?.[0] ?? ''} onChange={(e) => patch({ levels: e.target.value ? [Number(e.target.value)] : undefined })} className="field">
            <option value="">Any level</option>
            {LEVELS.map((l) => <option key={l} value={l}>{l === 500 ? '500 and up' : `${l} level`}</option>)}
          </select>
          <select aria-label="Credits" value={filters.credits ?? ''} onChange={(e) => patch({ credits: Number(e.target.value) || undefined })} className="field">
            <option value="">Any credits</option>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'credit' : 'credits'}</option>)}
          </select>
          <select aria-label="Semester offered" value={filters.term ?? ''} onChange={(e) => patch({ term: e.target.value || undefined })} className="field">
            <option value="">Any season</option>
            <option value="Fall">Usually fall</option>
            <option value="Spring">Usually spring</option>
            {terms.map((t) => <option key={t} value={t}>Listed for {t}</option>)}
          </select>
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-ink" checked={!!filters.readyOnly} onChange={(e) => patch({ readyOnly: e.target.checked || undefined })} /> I have the prerequisites</label>
          {count > 0 && <Button look="link" className="justify-self-start" onClick={() => setFilters({ requirement: filters.requirement })}>Clear filters</Button>}
        </div>
      </Expand>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 pt-3 pb-2 text-[12.5px] text-soft">
        <p role="status" className="min-w-0 flex-1 basis-40">
          {pending ? 'Searching' : !results.length ? 'No courses match'
            : filters.requirement ? 'Counts for this requirement'
            : typed ? 'Best matches'
            : interests.length ? 'From your interests'
            : listedIn.size ? 'Named in your requirements' : 'All courses'}
          {!pending && !vectorsReady && asking && ', by keyword while the rest loads'}
        </p>
        <label className="flex items-center gap-1.5">Add to
          <select value={target} onChange={(e) => onTarget(e.target.value)} className="h-7 rounded-md border border-line bg-surface px-1.5 font-medium text-ink">
            {semesters.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        {filters.requirement && (
          <button className="inline-flex max-w-full basis-full items-center gap-1.5 text-left text-ink" aria-label={`Stop filtering by ${filters.requirement.label}`} onClick={() => patch({ requirement: undefined })}>
            <Badge><span className="truncate">{filters.requirement.label}</span><X size={12} /></Badge>
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {!query.trim() && !filters.requirement && !interests.length && (
          <div className="flex flex-wrap gap-1.5 px-2 pb-3">
            {STARTERS.map((s) => <button key={s} className="rounded-full border border-line px-3 py-1 text-[12.5px] text-body transition-colors hover:border-edge" onClick={() => setQuery(s)}>{s}</button>)}
          </div>
        )}
        {done.length > 0 && (
          <p className="flex flex-wrap items-center gap-2 px-2 pb-2 text-[12.5px] text-soft">Already completed:
            {done.map((c) => <button key={c.code} onClick={() => onOpen(c.code)} title={c.title} className="text-ink underline decoration-edge underline-offset-3"><Code>{c.code}</Code></button>)}
          </p>
        )}
        {!pending && !results.length && <p className="px-2 text-soft">{count ? 'Try clearing a filter.' : 'Try a broader word, or a course code such as ECON 103.'}</p>}
        {pending ? <div className="px-2"><ResultBones /></div> : (
          <ul ref={list} aria-label="Results">
            {visible.map((r, i) => {
              const { course } = r;
              const place = planned.get(course.code);
              return (
                <li key={course.code} className={cn('flex items-center gap-2 rounded-lg pr-2 transition-colors hover:bg-sunken', i === active && 'bg-sunken')}>
                  <button onClick={() => open(r)} className="grid min-w-0 flex-1 gap-0.5 px-2 py-2.5 text-left" aria-label={`${course.code} ${course.title}, details`}>
                    <span className="flex items-baseline gap-2"><Code>{course.code}</Code><span className="font-mono text-[11.5px] text-body">{showCredits(course.credits)} cr</span></span>
                    <span className="truncate text-[13px] text-body">{course.title}</span>
                  </button>
                  {place ? <span className="flex shrink-0 items-center gap-1 text-[12.5px] text-body"><Check size={13} />{place}</span>
                    : <Button look="ghost" className="!px-2.5 hover:!bg-line" icon={<Plus size={14} />} aria-label={`Add ${course.code} to ${target}`} onClick={() => onAdd(course.code, target)}>Add</Button>}
                </li>
              );
            })}
          </ul>
        )}
        {!pending && shown < results.length && <Button look="ghost" className="mt-1 w-full" onClick={() => setShown(shown + PAGE)}>Show more</Button>}
      </div>
    </>
  );
}
