import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CourseCard } from './components/CourseCard';
import { CoursePicker } from './components/CoursePicker';
import { PlanView } from './components/PlanView';
import { ProgramView } from './components/ProgramView';
import { decodePlan, encodePlan, nextSemesters, type Semester } from './lib/plan';
import { CourseSearch, Vectors, type Filters } from './lib/search';
import type { CatalogData, Program } from './lib/types';
import { useStored } from './lib/useStored';

type Tab = 'find' | 'program' | 'plan';
const LEVELS = [100, 200, 300, 400, 500];
const STARTERS = ['Climate change', 'Starting a business', 'How the brain works', 'Video games', 'Criminal justice', 'Creative writing'];
const PAGE = 20;

async function load<T>(name: string): Promise<T> {
  const response = await fetch(`./data/${name}.json`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
}

export function App() {
  const [data, setData] = useState<CatalogData | null>(null);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [failed, setFailed] = useState(false);
  const [vectorsReady, setVectorsReady] = useState(false);

  const [tab, setTab] = useState<Tab>('find');
  const [query, setQuery] = useStored('query', '');
  const [programId, setProgramId] = useStored('program', '');
  const [taken, setTaken] = useStored<string[]>('taken', []);
  const [plan, setPlan] = useStored<Semester[]>('plan', nextSemesters(new Date(), 4).map((name) => ({ name, courses: [] })));
  const [filters, setFilters] = useState<Filters>({});
  const [shown, setShown] = useState(PAGE);
  const [shared, setShared] = useState<NonNullable<ReturnType<typeof decodePlan>> | null>(null);

  const search = useMemo(() => (data ? new CourseSearch(data.courses, data.subjects) : null), [data]);
  const byCode = useMemo(() => new Map(data?.courses.map((c) => [c.code, c])), [data]);

  useEffect(() => {
    Promise.all([load<CatalogData>('courses'), load<Program[]>('programs')])
      .then(([courses, list]) => {
        setData(courses);
        setPrograms(list);
      })
      .catch(() => setFailed(true));
  }, []);

  // Word vectors are the largest file. Keyword search works until they arrive.
  useEffect(() => {
    if (!search) return;
    load<ConstructorParameters<typeof Vectors>[0]>('vectors')
      .then((v) => {
        search.vectors = new Vectors(v);
        setVectorsReady(true);
      })
      .catch(() => undefined);
  }, [search]);

  const readHash = useRef(false);
  useEffect(() => {
    if (!data || readHash.current) return;
    readHash.current = true;
    const match = location.hash.match(/^#plan=(.+)$/);
    if (match) setShared(decodePlan(match[1], byCode));
  }, [data, byCode]);

  const program = programs.find((p) => p.id === programId);
  const takenSet = useMemo(() => new Set(taken), [taken]);
  const planned = useMemo(() => new Map(plan.flatMap((s) => s.courses.map((c) => [c, s.name] as const))), [plan]);

  const deferredQuery = useDeferredValue(query);
  const results = useMemo(() => {
    if (!search) return [];
    return search.search(deferredQuery, { taken: takenSet, program: new Set(program?.courses), subject: program?.subject, filters }, 200);
    // vectorsReady re-ranks once the vectors arrive
  }, [search, deferredQuery, takenSet, program, filters, vectorsReady]);
  useEffect(() => setShown(PAGE), [deferredQuery, filters, programId]);

  const setCourse = useCallback((code: string, semester: string) => {
    setPlan((old) =>
      old.map((s) => {
        const rest = s.courses.filter((c) => c !== code);
        return { ...s, courses: s.name === semester ? [...rest, code] : rest };
      }),
    );
  }, [setPlan]);

  const toggleTaken = useCallback((code: string) => {
    setTaken((old) => (old.includes(code) ? old.filter((c) => c !== code) : [...old, code]));
    setCourse(code, '');
  }, [setTaken, setCourse]);

  const patch = (change: Partial<Filters>) => setFilters((old) => ({ ...old, ...change }));
  const flip = <T,>(list: T[] = [], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  if (failed)
    return <main className="empty"><h1>The course list didn't load</h1><p>Check your connection and reload the page.</p></main>;
  if (!data) return <main className="empty" aria-busy="true"><p>Loading courses…</p></main>;

  const terms = [...new Set(data.courses.flatMap((c) => c.offered ?? []))]
    .filter((t) => data.courses.filter((c) => c.offered?.includes(t)).length > 150);
  const browsing = !deferredQuery.trim();
  const active = Object.values(filters).some((v) => (Array.isArray(v) ? v.length : v));
  const kinds = ['Major', 'Minor', 'Associate'] as const;

  return (
    <>
      <header className="top">
        <div className="wrap">
          <p className="brand">Course Recommender <span>for UMass Amherst</span></p>
          <h1><label htmlFor="q">What do you want to learn about?</label></h1>
          <form role="search" onSubmit={(e) => { e.preventDefault(); setTab('find'); }}>
            <input
              id="q"
              type="search"
              value={query}
              placeholder="Try “disease outbreaks” or “music, psychology”"
              onChange={(e) => { setQuery(e.target.value); setTab('find'); }}
            />
            <div className="program-pick">
              <label htmlFor="program">Your program</label>
              <select id="program" value={programId} onChange={(e) => setProgramId(e.target.value)}>
                <option value="">Any or undecided</option>
                {kinds.map((kind) => (
                  <optgroup key={kind} label={{ Major: 'Majors', Minor: 'Minors', Associate: 'Associate degrees' }[kind]}>
                    {programs.filter((p) => p.kind === kind).map((p) => (
                      <option key={p.id} value={p.id}>{p.name}{kind === 'Minor' ? ' (minor)' : kind === 'Associate' ? ' (associate)' : ''}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </form>
          <nav aria-label="Views">
            {([['find', 'Find courses'], ['program', 'Requirements'], ['plan', `Plan${planned.size ? ` (${planned.size})` : ''}`]] as const).map(([id, label]) => (
              <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>
            ))}
          </nav>
        </div>
      </header>

      {shared && (
        <div className="wrap banner" role="status">
          <p>This link contains a shared plan with {shared.plan.reduce((n, s) => n + s.courses.length, 0)} courses. Opening it replaces the plan saved in this browser.</p>
          <button className="primary" onClick={() => {
            setPlan(shared.plan); setTaken(shared.taken); setProgramId(shared.program); setTab('plan');
            setShared(null); history.replaceState(null, '', location.pathname);
          }}>Open shared plan</button>
          <button className="quiet" onClick={() => { setShared(null); history.replaceState(null, '', location.pathname); }}>Keep mine</button>
        </div>
      )}

      <main className="wrap">
        {tab === 'find' && (
          <div className="find">
            <aside aria-label="Filters">
              <section>
                <CoursePicker label="Courses you've taken" placeholder="e.g. MATH 131" courses={data.courses} exclude={takenSet} onPick={toggleTaken} />
                {taken.length > 0 && (
                  <ul className="chips">
                    {taken.map((c) => <li key={c}><button onClick={() => toggleTaken(c)} aria-label={`Remove ${c}`}>{c} ×</button></li>)}
                  </ul>
                )}
              </section>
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
              {browsing && (
                <div className="starters">
                  {STARTERS.map((s) => <button key={s} onClick={() => setQuery(s)}>{s}</button>)}
                </div>
              )}
              <p className="count" role="status">
                {browsing
                  ? program ? `Starting with courses named in the ${program.name} requirements` : `Browsing ${data.courses.length.toLocaleString()} courses. Describe an interest to get recommendations.`
                  : results.length ? `Best matches for “${deferredQuery.trim()}”` : 'No courses match'}
              </p>
              {!results.length && (
                <p className="muted">{active ? 'Try clearing a filter.' : 'Try a broader word, or a course code such as ECON 103.'}</p>
              )}
              <ul className="courses">
                {results.slice(0, shown).map((r) => (
                  <CourseCard
                    key={r.course.code} course={r.course} result={r} programName={program?.name} genEdNames={data.genEd}
                    taken={takenSet} semesters={plan.map((s) => s.name)} plannedIn={planned.get(r.course.code)}
                    onPlan={setCourse} onTaken={toggleTaken}
                  />
                ))}
              </ul>
              {shown < results.length && <button className="quiet more" onClick={() => setShown(shown + PAGE)}>Show more</button>}
            </section>
          </div>
        )}
        {tab === 'program' && <ProgramView program={program} byCode={byCode} taken={takenSet} planned={planned} onToggleTaken={toggleTaken} />}
        {tab === 'plan' && (
          <PlanView
            plan={plan} taken={taken} courses={data.courses} byCode={byCode} genEdNames={data.genEd} onPlan={setCourse}
            onAddSemester={() => setPlan((old) => {
              const [season, year] = (old.at(-1)?.name ?? 'Spring 2027').split(' ');
              return [...old, { name: season === 'Fall' ? `Spring ${+year + 1}` : `Fall ${year}`, courses: [] }];
            })}
            shareUrl={() => `${location.origin}${location.pathname}#plan=${encodePlan(plan, taken, programId)}`}
          />
        )}
      </main>

      <footer className="wrap">
        <p>
          Student project, not affiliated with UMass Amherst. Courses and requirements come from the{' '}
          <a href="https://catalog.umass.edu/undergradguide/2026-2027/default.html">{data.edition} Guide to Undergraduate Programs</a>,
          CICS course pages and the registrar's Gen Ed list, collected {data.built}. Check SPIRE and your advisor before registering.
        </p>
      </footer>
    </>
  );
}
