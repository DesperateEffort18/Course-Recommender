import { ArrowDown, ArrowUp, ListFilter, Plus, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { filterByText, sortCourses, type SortKey } from '../lib/catalog';
import { showCredits } from '../lib/plan';
import { passes, type Filters } from '../lib/search';
import type { CatalogData, Course } from '../lib/types';
import { Button, cn, Code, Expand } from './ui';

export interface CatalogState {
  text: string;
  filters: Filters;
  mine: boolean;
  sort: SortKey;
  down: boolean;
}
export const CATALOG_START: CatalogState = { text: '', filters: {}, mine: false, sort: 'code', down: false };

interface Props {
  data: CatalogData;
  state: CatalogState;
  onState: (state: CatalogState) => void;
  taken: Set<string>;
  planned: Map<string, string>;
  listedIn: Map<string, string[]>;
  semesters: string[];
  onAdd: (code: string, semester: string) => void;
  onOpen: (code: string) => void;
}

const SORTS: [SortKey, string][] = [['code', 'Course'], ['title', 'Title'], ['level', 'Level'], ['credits', 'Credits'], ['offered', 'Offered']];
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 sm:grid-cols-[9rem_minmax(0,1fr)_5rem_7rem]';
const PAGE = 100;
const EMPTY = new Set<string>();

/** The whole catalog as one list that can be sorted and filtered. */
export function CatalogView({ data, state, onState, taken, planned, listedIn, semesters, onAdd, onOpen }: Props) {
  const { filters, mine, sort, down } = state;
  const text = useDeferredValue(state.text);
  const [filtering, setFiltering] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const end = useRef<HTMLDivElement>(null);
  const patch = (change: Partial<CatalogState>) => onState({ ...state, ...change });
  const narrow = (change: Partial<Filters>) => patch({ filters: { ...filters, ...change } });

  const sorted = useMemo(() => sortCourses(data.courses, sort, down), [data, sort, down]);
  const list = useMemo(
    () => filterByText(sorted, text).filter((c) => passes(c, filters, EMPTY) && (!mine || listedIn.has(c.code))),
    [sorted, text, filters, mine, listedIn],
  );
  useEffect(() => setShown(PAGE), [list]);
  // Drawing thousands of rows at once is slow, so add more as the end comes into view.
  useEffect(() => {
    if (!end.current || shown >= list.length) return;
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && setShown((n) => n + PAGE), { rootMargin: '600px' });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [shown, list]);

  const count = [filters.subject, filters.levels?.length, filters.credits, filters.genEd?.length, filters.term, mine].filter(Boolean).length;
  const row = (c: Course) => (
    <li key={c.code} className={cn('border-t border-line px-6 py-3 transition-colors hover:bg-sunken/50', COLUMNS)}>
      <button onClick={() => onOpen(c.code)} aria-label={`${c.code} ${c.title}, details`} className="min-w-0 text-left sm:contents">
        <Code className="block">{c.code}</Code>
        <span className="block truncate text-[13px] text-soft">{c.title}</span>
      </button>
      <span className="hidden font-mono text-[12px] text-soft sm:block">{showCredits(c.credits)} cr</span>
      <span className="flex justify-end text-[12.5px] text-body">
        {taken.has(c.code) ? 'Taken' : planned.get(c.code) ?? (
          <span className="relative inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-soft transition-colors focus-within:bg-line hover:bg-line hover:text-ink">
            <Plus size={14} />Add
            {/* The real menu sits invisibly over the label, so rows stay quiet but work like any other. */}
            <select aria-label={`Add ${c.code} to a semester`} value="" onChange={(e) => onAdd(c.code, e.target.value)} className="absolute inset-0 w-full opacity-0">
              <option value="">Add to</option>
              {semesters.map((s) => <option key={s}>{s}</option>)}
            </select>
          </span>
        )}
      </span>
    </li>
  );

  return (
    <div className="mx-auto max-w-4xl px-6 pb-10">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-soft" />
          <input type="search" aria-label="Filter by code or title" className="field !pl-9" value={state.text} placeholder="Code or title" onChange={(e) => patch({ text: e.target.value })} />
        </div>
        <Button className="!h-9" icon={<ListFilter size={14} />} aria-expanded={filtering} onClick={() => setFiltering(!filtering)}>Filters{count > 0 && ` (${count})`}</Button>
      </div>
      <Expand open={filtering} className="pt-3">
        <div className="grid grid-cols-2 items-center gap-3 rounded-xl border border-line bg-surface p-4 text-[13px] sm:grid-cols-3">
          <select aria-label="Subject" className="field" value={filters.subject ?? ''} onChange={(e) => narrow({ subject: e.target.value || undefined })}>
            <option value="">All subjects</option>
            {Object.entries(data.subjects).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <select aria-label="Level" className="field" value={filters.levels?.[0] ?? ''} onChange={(e) => narrow({ levels: e.target.value ? [Number(e.target.value)] : undefined })}>
            <option value="">Any level</option>
            {[100, 200, 300, 400].map((l) => <option key={l} value={l}>{l} level</option>)}
            <option value={500}>500 and up</option>
          </select>
          <select aria-label="Credits" className="field" value={filters.credits ?? ''} onChange={(e) => narrow({ credits: Number(e.target.value) || undefined })}>
            <option value="">Any credits</option>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'credit' : 'credits'}</option>)}
          </select>
          <select aria-label="Gen Ed" className="field" value={filters.genEd?.[0] ?? ''} onChange={(e) => narrow({ genEd: e.target.value ? [e.target.value] : undefined })}>
            <option value="">Any Gen Ed</option>
            {Object.entries(data.genEd).map(([g, name]) => <option key={g} value={g}>{name}</option>)}
          </select>
          <select aria-label="Season" className="field" value={filters.term ?? ''} onChange={(e) => narrow({ term: e.target.value || undefined })}>
            <option value="">Any season</option>
            <option value="Fall">Usually fall</option>
            <option value="Spring">Usually spring</option>
          </select>
          {listedIn.size > 0 && <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-ink" checked={mine} onChange={(e) => patch({ mine: e.target.checked })} /> Named in my programs</label>}
        </div>
      </Expand>
      <div className="mt-4 mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-soft">
        <span role="status">{list.length.toLocaleString()} {list.length === 1 ? 'course' : 'courses'}</span>
        {(state.text || count > 0) && <Button look="link" onClick={() => patch({ text: '', filters: {}, mine: false })}>Clear</Button>}
        <label className="ml-auto flex items-center gap-2">Sort by
          <select className="h-8 rounded-lg border border-line bg-surface px-2 text-ink" value={`${sort}${down ? '-' : ''}`} onChange={(e) => patch({ sort: e.target.value.replace('-', '') as SortKey, down: e.target.value.endsWith('-') })}>
            {SORTS.flatMap(([key, name]) => {
              const words = key === 'title' || key === 'code' || key === 'offered';
              return [<option key={key} value={key}>{name}, {words ? 'A to Z' : 'low to high'}</option>, <option key={`${key}-`} value={`${key}-`}>{name}, {words ? 'Z to A' : 'high to low'}</option>];
            })}
          </select>
        </label>
      </div>

      <div className="rounded-xl border border-line bg-surface">
        <div className={cn('sticky top-0 z-10 rounded-t-xl bg-surface px-6 py-3 text-[12px] font-medium text-soft max-sm:hidden', COLUMNS)}>
          {SORTS.filter(([key]) => key === 'code' || key === 'title' || key === 'credits').map(([key, name]) => (
            <button
              key={key} aria-pressed={sort === key} aria-label={`Sort by ${name.toLowerCase()}${sort === key ? `, now ${down ? 'descending' : 'ascending'}` : ''}`}
              className={cn('flex items-center gap-1 rounded text-left hover:text-ink', sort === key && 'text-ink')}
              onClick={() => patch({ sort: key, down: sort === key && !down })}
            >
              {name}{sort === key && (down ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
            </button>
          ))}
          <span />
        </div>
        <ul aria-label="All courses" className="max-sm:[&>li:first-child]:border-t-0">{list.slice(0, shown).map(row)}</ul>
        {!list.length && <p className="border-t border-line px-6 py-10 text-center text-soft">No courses match.</p>}
      </div>
      <p className="mt-4 text-[12px] text-soft">From the {data.edition} guide. Check SPIRE for each semester's schedule.</p>
      <div ref={end} />
    </div>
  );
}
