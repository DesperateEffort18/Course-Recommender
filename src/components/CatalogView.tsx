import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { filterByText, sortCourses, whenOffered, type SortKey } from '../lib/catalog';
import { showCredits } from '../lib/plan';
import { passes, type Filters } from '../lib/search';
import type { CatalogData, Course } from '../lib/types';
import { Badge, Button, cn, Code } from './ui';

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
const COLUMNS = 'sm:grid sm:grid-cols-[8.5rem_minmax(0,1fr)_3.5rem_4.5rem_8.5rem_9rem] sm:items-center sm:gap-3';
const PAGE = 100;
const EMPTY = new Set<string>();

/** The whole catalog as one list that can be sorted and filtered. */
export function CatalogView({ data, state, onState, taken, planned, listedIn, semesters, onAdd, onOpen }: Props) {
  const { filters, mine, sort, down } = state;
  const text = useDeferredValue(state.text);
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

  const active = !!(state.text || mine || filters.subject || filters.levels?.length || filters.credits || filters.genEd?.length || filters.term);
  const select = 'h-9 min-w-0 rounded-lg border border-line bg-surface px-2.5 text-[13px]';
  const row = (c: Course) => {
    const when = whenOffered(c);
    return (
      <li key={c.code} className={cn('border-t border-line px-4 py-2.5 transition-colors hover:bg-sunken/60', COLUMNS)}>
        <span className="flex items-baseline justify-between sm:block"><Code>{c.code}</Code><span className="font-mono text-[11.5px] text-faint sm:hidden">{showCredits(c.credits)} cr</span></span>
        <span className="min-w-0">
          <button onClick={() => onOpen(c.code)} className={cn('text-left text-[13.5px] leading-snug hover:text-accent-ink hover:underline', c.untitled && 'text-faint')} aria-label={`${c.code} ${c.title}, details`}>{c.title}</button>
          {c.genEd && <span className="mt-1 flex flex-wrap gap-1">{c.genEd.map((g) => <Badge key={g} title={data.genEd[g]}><span className="font-mono">{g}</span></Badge>)}</span>}
        </span>
        <span className="hidden font-mono text-[12.5px] text-soft sm:block">{c.code.match(/\d/)?.[0]}00</span>
        <span className="hidden font-mono text-[12.5px] text-soft sm:block">{showCredits(c.credits)}</span>
        <span className="mt-1 block text-[12.5px] text-soft sm:mt-0">{when || <span className="text-faint">Not listed</span>}</span>
        <span className="mt-2 block sm:mt-0">
          {taken.has(c.code) ? <Badge tone="ok">Taken</Badge> : planned.has(c.code) ? <Badge>{planned.get(c.code)}</Badge> : (
            <select aria-label={`Add ${c.code} to a semester`} value="" onChange={(e) => onAdd(c.code, e.target.value)} className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-[12.5px]">
              <option value="">Add to plan</option>
              {semesters.map((s) => <option key={s}>{s}</option>)}
            </select>
          )}
        </span>
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-10">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input type="search" aria-label="Filter by code or title" className="field !pl-9" value={state.text} placeholder="Code or title" onChange={(e) => patch({ text: e.target.value })} />
        </div>
        <select aria-label="Subject" className={cn(select, 'flex-1 sm:w-40 sm:flex-none')} value={filters.subject ?? ''} onChange={(e) => narrow({ subject: e.target.value || undefined })}>
          <option value="">All subjects</option>
          {Object.entries(data.subjects).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
        <select aria-label="Level" className={select} value={filters.levels?.[0] ?? ''} onChange={(e) => narrow({ levels: e.target.value ? [Number(e.target.value)] : undefined })}>
          <option value="">Any level</option>
          {[100, 200, 300, 400].map((l) => <option key={l} value={l}>{l} level</option>)}
          <option value={500}>500 and up</option>
        </select>
        <select aria-label="Credits" className={select} value={filters.credits ?? ''} onChange={(e) => narrow({ credits: Number(e.target.value) || undefined })}>
          <option value="">Any credits</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'credit' : 'credits'}</option>)}
        </select>
        <select aria-label="Gen Ed" className={cn(select, 'max-w-48')} value={filters.genEd?.[0] ?? ''} onChange={(e) => narrow({ genEd: e.target.value ? [e.target.value] : undefined })}>
          <option value="">Any Gen Ed</option>
          {Object.entries(data.genEd).map(([g, name]) => <option key={g} value={g}>{g}: {name}</option>)}
        </select>
        <select aria-label="Season" className={select} value={filters.term ?? ''} onChange={(e) => narrow({ term: e.target.value || undefined })}>
          <option value="">Any season</option>
          <option value="Fall">Usually fall</option>
          <option value="Spring">Usually spring</option>
        </select>
        <select aria-label="Sort by" className={cn(select, 'sm:hidden')} value={`${sort}${down ? '-' : ''}`} onChange={(e) => patch({ sort: e.target.value.replace('-', '') as SortKey, down: e.target.value.endsWith('-') })}>
          {SORTS.flatMap(([key, name]) => [<option key={key} value={key}>Sort: {name}, {key === 'title' || key === 'code' || key === 'offered' ? 'A to Z' : 'low to high'}</option>, <option key={`${key}-`} value={`${key}-`}>Sort: {name}, {key === 'title' || key === 'code' || key === 'offered' ? 'Z to A' : 'high to low'}</option>])}
        </select>
        {listedIn.size > 0 && <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="size-4 accent-accent" checked={mine} onChange={(e) => patch({ mine: e.target.checked })} /> Named in my programs</label>}
      </div>
      <p className="mb-3 flex flex-wrap items-center gap-x-3 text-[12.5px] text-soft">
        <span role="status">{list.length === data.courses.length ? `All ${list.length.toLocaleString()} courses` : `${list.length.toLocaleString()} of ${data.courses.length.toLocaleString()} courses`}</span>
        {active && <Button look="link" className="!text-[12.5px]" onClick={() => patch({ text: '', filters: {}, mine: false })}>Clear filters</Button>}
        <span className="text-faint">From the {data.edition} guide, which doesn't say when most courses run. SPIRE has each semester's schedule.</span>
      </p>

      <div className="rounded-xl border border-line bg-surface">
        <div className={cn('sticky top-0 z-10 hidden rounded-t-xl bg-surface px-4 py-2 text-[12px] font-medium text-soft shadow-[0_1px_0_var(--line)]', COLUMNS)}>
          {SORTS.map(([key, name]) => (
            <button
              key={key} aria-pressed={sort === key} aria-label={`Sort by ${name.toLowerCase()}${sort === key ? `, now ${down ? 'descending' : 'ascending'}` : ''}`}
              className={cn('flex items-center gap-1 rounded py-1 text-left hover:text-ink', sort === key && 'text-ink')}
              onClick={() => patch({ sort: key, down: sort === key && !down })}
            >
              {name}{sort === key && (down ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
            </button>
          ))}
          <span>Your plan</span>
        </div>
        <ul aria-label="All courses" className="max-sm:[&>li:first-child]:border-t-0">{list.slice(0, shown).map(row)}</ul>
        {!list.length && <p className="border-t border-line px-4 py-10 text-center text-soft">No courses match these filters.</p>}
      </div>
      <div ref={end} />
    </div>
  );
}
