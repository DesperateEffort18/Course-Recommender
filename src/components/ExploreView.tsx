import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { CourseSearch, Filters } from '../lib/search';
import type { CatalogData } from '../lib/types';
import { CourseCard } from './CourseCard';

const LEVELS = [100, 200, 300, 400, 500];
const STARTERS = ['Climate change', 'Starting a business', 'How the brain works', 'Video games', 'Criminal justice', 'Creative writing'];
const PAGE = 20;

interface Props {
  data: CatalogData;
  search: CourseSearch;
  /** Re-ranks when the word vectors arrive. */
  vectorsReady: boolean;
  query: string;
  setQuery: (query: string) => void;
  filters: Filters;
  setFilters: (filters: Filters) => void;
  taken: Set<string>;
  /** Course code to the student's programs that name it. */
  listedIn: Map<string, string[]>;
  subjects: Set<string>;
  semesters: string[];
  planned: Map<string, string>;
  onPlan: (code: string, semester: string) => void;
  onTaken: (code: string) => void;
}

export function ExploreView(props: Props) {
  const { data, search, vectorsReady, query, setQuery, filters, setFilters, taken, listedIn, subjects, semesters, planned, onPlan, onTaken } = props;
  const [shown, setShown] = useState(PAGE);
  const deferredQuery = useDeferredValue(query);
  const results = useMemo(
    () => search.search(deferredQuery, { taken, program: new Set(listedIn.keys()), subjects, filters }, 200),
    [search, vectorsReady, deferredQuery, taken, listedIn, subjects, filters],
  );
  useEffect(() => setShown(PAGE), [deferredQuery, filters, listedIn]);

  const patch = (change: Partial<Filters>) => setFilters({ ...filters, ...change });
  const flip = <T,>(list: T[] = [], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const terms = useMemo(
    () => [...new Set(data.courses.flatMap((c) => c.offered ?? []))].filter((t) => data.courses.filter((c) => c.offered?.includes(t)).length > 150),
    [data],
  );
  const browsing = !deferredQuery.trim();
  const active = Object.values(filters).some((v) => (Array.isArray(v) ? v.length : v));

  return (
    <>
      <form role="search" className="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="q">What do you want to learn about?</label>
        <input id="q" type="search" value={query} placeholder="Try “disease outbreaks” or “music, psychology”" onChange={(e) => setQuery(e.target.value)} />
      </form>
      <div className="find">
        <aside aria-label="Filters">
          <details open={typeof window !== 'undefined' && window.innerWidth > 820}>
            <summary>Filters</summary>
            <label className="field">Subject
              <select value={filters.subject ?? ''} onChange={(e) => patch({ subject: e.target.value || undefined })}>
                <option value="">All {Object.keys(data.subjects).length} subjects</option>
                {Object.entries(data.subjects).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
            <label className="field">When
              <select value={filters.term ?? ''} onChange={(e) => patch({ term: e.target.value || undefined })}>
                <option value="">Any semester</option>
                <option value="Fall">Usually fall</option>
                <option value="Spring">Usually spring</option>
                {terms.map((t) => <option key={t} value={t}>Listed for {t}</option>)}
              </select>
            </label>
            <label className="field">Credits
              <select value={filters.credits ?? ''} onChange={(e) => patch({ credits: Number(e.target.value) || undefined })}>
                <option value="">Any</option>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <fieldset>
              <legend>Level</legend>
              <div className="toggles">
                {LEVELS.map((l) => <button key={l} aria-pressed={!!filters.levels?.includes(l)} onClick={() => patch({ levels: flip(filters.levels, l) })}>{l}</button>)}
              </div>
            </fieldset>
            <fieldset>
              <legend>Gen Ed</legend>
              <div className="toggles">
                {Object.entries(data.genEd).map(([g, name]) => (
                  <button key={g} title={name} aria-label={`${g}, ${name}`} aria-pressed={!!filters.genEd?.includes(g)} onClick={() => patch({ genEd: flip(filters.genEd, g) })}>{g}</button>
                ))}
              </div>
            </fieldset>
            <label className="check">
              <input type="checkbox" checked={!!filters.readyOnly} onChange={(e) => patch({ readyOnly: e.target.checked })} />
              Hide courses whose listed prerequisites I haven't taken
            </label>
            {active && <button className="link" onClick={() => setFilters({})}>Clear filters</button>}
          </details>
        </aside>

        <section className="results" aria-label="Courses">
          {filters.requirement && (
            <p className="requirement-filter">
              Showing courses for <b>{filters.requirement.label}</b>
              <button className="link" onClick={() => patch({ requirement: undefined })}>Show all courses</button>
            </p>
          )}
          {browsing && !filters.requirement && (
            <div className="starters">
              {STARTERS.map((s) => <button key={s} onClick={() => setQuery(s)}>{s}</button>)}
            </div>
          )}
          <p className="count" role="status">
            {browsing
              ? filters.requirement ? `Courses that count for “${filters.requirement.label}”` : listedIn.size ? 'Starting with courses listed in your requirements' : `Browsing ${data.courses.length.toLocaleString()} courses. Describe an interest to get recommendations.`
              : results.length ? `Best matches for “${deferredQuery.trim()}”` : 'No courses match'}
          </p>
          {!results.length && (
            <p className="muted">{active ? 'Try clearing a filter.' : 'Try a broader word, or a course code such as ECON 103.'}</p>
          )}
          <ul className="courses">
            {results.slice(0, shown).map((r) => (
              <CourseCard
                key={r.course.code} course={r.course} result={r} programNames={listedIn.get(r.course.code)} genEdNames={data.genEd}
                taken={taken} semesters={semesters} plannedIn={planned.get(r.course.code)}
                onPlan={onPlan} onTaken={onTaken}
              />
            ))}
          </ul>
          {shown < results.length && <button className="quiet more" onClick={() => setShown(shown + PAGE)}>Show more</button>}
        </section>
      </div>
    </>
  );
}
