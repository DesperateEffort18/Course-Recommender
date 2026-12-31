import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExploreView } from './components/ExploreView';
import { PlanView } from './components/PlanView';
import { ProfileView } from './components/ProfileView';
import { RequirementsView } from './components/RequirementsView';
import { SaveWork } from './components/SaveWork';
import { explainPlan, programName } from './lib/explain';
import { bySemester, decodePlan, encodePlan, nextSemesters, readChoices, semestersBetween, type Semester } from './lib/plan';
import { buildPlan, candidates } from './lib/planner';
import { isOpen, matchAll, matchGenEd, type Row } from './lib/requirements';
import { CourseSearch, Vectors, type Filters } from './lib/search';
import { currentGoals, download, readSave, saveName, writeSave } from './lib/saveFile';
import type { CatalogData, Choice, Goals, Program } from './lib/types';
import { useStored } from './lib/useStored';

type Tab = 'profile' | 'requirements' | 'plan' | 'explore';

async function load<T>(name: string): Promise<T> {
  const response = await fetch(`./data/${name}.json`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
}

const upcoming = nextSemesters(new Date(), 8);
const defaultGoals: Goals = { interests: [], start: upcoming[0], finish: upcoming[7], maxCredits: 17 };

export function App() {
  const [data, setData] = useState<CatalogData | null>(null);
  const [programList, setProgramList] = useState<Program[]>([]);
  const [failed, setFailed] = useState(false);
  const [vectorsReady, setVectorsReady] = useState(false);

  const [tab, setTab] = useState<Tab>('profile');
  const [choices, setChoices] = useStored<Choice[]>('programs', []);
  const [taken, setTaken] = useStored<string[]>('taken', []);
  const [goals, setGoals] = useStored<Goals>('goals', defaultGoals);
  const [plan, setPlan] = useStored<Semester[]>('plan', []);
  /** Courses the planner added, which a rebuild may replace. Everything else in the plan is the student's own. */
  const [suggested, setSuggested] = useStored<string[]>('suggested', []);
  const [removed, setRemoved] = useStored<string[]>('removed', []);
  const [report, setReport] = useStored<{ leftOver: string[]; unfilled: string[] } | null>('report', null);
  const [query, setQuery] = useStored('query', '');
  const [filters, setFilters] = useState<Filters>({});
  const [shared, setShared] = useState<NonNullable<ReturnType<typeof decodePlan>> | null>(null);

  const search = useMemo(() => (data ? new CourseSearch(data.courses, data.subjects) : null), [data]);
  const byCode = useMemo(() => new Map(data?.courses.map((c) => [c.code, c])), [data]);
  const programs = useMemo(() => new Map(programList.map((p) => [p.id, p])), [programList]);

  useEffect(() => {
    Promise.all([load<CatalogData>('courses'), load<Program[]>('programs')])
      .then(([courses, list]) => {
        setData(courses);
        setProgramList(list);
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

  const opened = useRef(false);
  useEffect(() => {
    if (!data || opened.current) return;
    opened.current = true;
    const match = location.hash.match(/^#plan=(.+)$/);
    if (match) setShared(decodePlan(match[1], byCode, programs));
    // The first version saved a single program under another key.
    let old: unknown = null;
    try {
      old = JSON.parse(localStorage.getItem('program') ?? 'null');
      localStorage.removeItem('program');
    } catch { /* storage is blocked */ }
    setChoices((saved) => readChoices(saved.length ? saved : old, programs));
    // Drop anything a catalog update removed, and semesters that have passed.
    setTaken((list) => list.filter((c) => byCode.has(c)));
    setPlan((list) => list.map((s) => ({ ...s, courses: s.courses.filter((c) => byCode.has(c)) })));
    setGoals((g) => currentGoals(g, upcoming[0]));
  }, [data, byCode, programs, setChoices, setTaken, setPlan, setGoals]);

  const takenSet = useMemo(() => new Set(taken), [taken]);
  const planned = useMemo(() => new Map(plan.flatMap((s) => s.courses.map((c) => [c, s.name] as const))), [plan]);
  const { statuses, genEd } = useMemo(() => {
    const codes = [...new Set([...taken, ...planned.keys()])];
    const matched = matchAll(choices, programs, codes, byCode);
    return { statuses: matched, genEd: matchGenEd(codes, byCode, matched) };
  }, [choices, programs, taken, planned, byCode]);

  const listedIn = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of statuses)
      for (const r of s.rows)
        if ('need' in r.rule) for (const c of r.rule.of ?? []) {
          const names = map.get(c) ?? [];
          if (!names.includes(programName(s.program))) map.set(c, [...names, programName(s.program)]);
        }
    return map;
  }, [statuses]);
  const subjects = useMemo(() => new Set(statuses.flatMap((s) => s.program.subject ?? [])), [statuses]);

  // vectorsReady re-scores once the vectors arrive.
  const interest = useMemo(() => search?.interestScores(goals.interests.join(',')) ?? new Map<string, number>(), [search, goals.interests, vectorsReady]);
  const eachInterest = useMemo(
    () => new Map(goals.interests.map((i) => [i, search?.interestScores(i) ?? new Map<string, number>()])),
    [search, goals.interests, vectorsReady],
  );
  const reasons = useMemo(
    () => explainPlan([...planned.keys()], taken, statuses, genEd, eachInterest, byCode),
    [planned, taken, statuses, genEd, eachInterest, byCode],
  );

  const setCourse = useCallback((code: string, semester: string) => {
    setPlan((old) => {
      const list = old.some((s) => s.name === semester) || !semester ? old : [...old, { name: semester, courses: [] }].sort((a, b) => bySemester(a.name, b.name));
      return list.map((s) => {
        const rest = s.courses.filter((c) => c !== code);
        return { ...s, courses: s.name === semester ? [...rest, code] : rest };
      });
    });
    // Once the student moves or removes a course, it's their decision.
    setSuggested((old) => old.filter((c) => c !== code));
    setRemoved((old) => [...old.filter((c) => c !== code), ...(semester ? [] : [code])]);
  }, [setPlan, setSuggested, setRemoved]);

  const toggleTaken = useCallback((code: string) => {
    setTaken((old) => (old.includes(code) ? old.filter((c) => c !== code) : [...old, code]));
    setPlan((old) => old.map((s) => ({ ...s, courses: s.courses.filter((c) => c !== code) })));
    setSuggested((old) => old.filter((c) => c !== code));
  }, [setTaken, setPlan, setSuggested]);

  const swap = (from: string, to: string) => {
    setPlan((old) => old.map((s) => ({ ...s, courses: s.courses.map((c) => (c === from ? to : c)) })));
    setSuggested((old) => old.filter((c) => c !== from));
    setRemoved((old) => [...old.filter((c) => c !== from && c !== to), from]);
  };

  if (failed)
    return <main className="empty"><h1>The course list didn't load</h1><p>Check your connection and reload the page.</p></main>;
  if (!data || !search) return <main className="empty" aria-busy="true"><p>Loading courses…</p></main>;

  const build = () => {
    const auto = new Set(suggested);
    const own = plan.map((s) => ({ ...s, courses: s.courses.filter((c) => !auto.has(c)) }));
    const names = [...new Set([...semestersBetween(goals.start, goals.finish), ...own.filter((s) => s.courses.length).map((s) => s.name)])].sort(bySemester);
    const semesters = names.map((name) => own.find((s) => s.name === name) ?? { name, courses: [] });
    const kept = new Set(semesters.flatMap((s) => s.courses));
    const result = buildPlan({
      courses: data.courses, programs, choices, taken, semesters, maxCredits: goals.maxCredits, interest, avoid: new Set(removed),
    });
    setPlan(result.semesters);
    setSuggested(result.semesters.flatMap((s) => s.courses).filter((c) => !kept.has(c)));
    setReport({
      leftOver: result.leftOver,
      unfilled: result.unfilled.map((r) => `${r.label} (${programs.has(r.programId) ? programName(programs.get(r.programId)!) : 'Gen Ed'})`),
    });
    setTab('plan');
    window.scrollTo(0, 0);
  };

  const saveToFile = () => {
    const name = saveName(new Date());
    download(name, writeSave({ choices, taken, goals, plan, suggested, removed }));
    return name;
  };

  const semesterNames = plan.length ? plan.map((s) => s.name) : semestersBetween(goals.start, goals.finish);
  const summary = choices.map((c) => programs.get(c.id)).filter((p): p is Program => !!p).map(programName).join(', ');

  return (
    <>
      <header className="top">
        <div className="wrap">
          <h1>Course Recommender <span>for UMass Amherst</span></h1>
          <p className="studying">{summary || 'Pick your majors and minors, see what they require, and get a plan that fits you.'}</p>
          <nav aria-label="Views">
            {([
              ['profile', 'My profile'], ['requirements', 'Requirements'], ['plan', 'My plan'], ['explore', 'Explore'],
            ] as const).map(([id, label]) => (
              <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>
            ))}
          </nav>
        </div>
      </header>

      {shared && (
        <div className="wrap banner" role="status">
          <p>This link contains a shared plan with {shared.plan.reduce((n, s) => n + s.courses.length, 0)} courses. Opening it replaces the plan and programs saved in this browser.</p>
          <button className="primary" onClick={() => {
            setPlan(shared.plan); setTaken(shared.taken); setChoices(shared.choices);
            setSuggested([]); setRemoved([]); setReport(null); setTab('plan');
            setShared(null); history.replaceState(null, '', location.pathname);
          }}>Open shared plan</button>
          <button className="quiet" onClick={() => { setShared(null); history.replaceState(null, '', location.pathname); }}>Keep mine</button>
        </div>
      )}

      <main className="wrap">
        {tab === 'profile' && (
          <ProfileView
            programs={programList} choices={choices} onChoices={setChoices} courses={data.courses} byCode={byCode}
            taken={taken} onToggleTaken={toggleTaken} onAddTaken={(codes) => codes.filter((c) => !takenSet.has(c)).forEach(toggleTaken)}
            goals={goals} onGoals={setGoals} hasPlan={planned.size > 0} onBuild={build}
          >
            <SaveWork
              isEmpty={!choices.length && !taken.length && !planned.size && !goals.interests.length}
              onSave={saveToFile} onRead={(text) => readSave(text, byCode, programs, defaultGoals)}
              onOpen={(s) => {
                setChoices(s.choices); setTaken(s.taken); setGoals(s.goals); setPlan(s.plan);
                setSuggested(s.suggested); setRemoved(s.removed); setReport(null);
              }}
            />
          </ProfileView>
        )}
        {tab === 'requirements' && (
          <RequirementsView
            statuses={statuses} genEd={genEd} byCode={byCode} taken={takenSet} planned={planned} onToggleTaken={toggleTaken}
            onFind={(row) => { setFilters({ requirement: row }); setQuery(''); setTab('explore'); window.scrollTo(0, 0); }}
            onProfile={() => setTab('profile')}
          />
        )}
        {tab === 'plan' && (
          <PlanView
            plan={plan} taken={taken} courses={data.courses} byCode={byCode} statuses={statuses} genEd={genEd} reasons={reasons}
            report={report} removed={removed.length} canBuild={choices.length > 0} onBuild={build} onProfile={() => setTab('profile')}
            onAllowRemoved={() => setRemoved([])} onPlan={setCourse} onTaken={toggleTaken} onSwap={swap}
            options={(row: Row, code) => {
              const others = [...takenSet, ...planned.keys()].filter((c) => c !== code);
              const open = [...statuses.flatMap((s) => s.rows), ...genEd].filter((r) => isOpen(r) || r.key === row.key);
              return candidates(row, data.courses, byCode, new Set(others), interest, open, subjects).filter((c) => c.code !== code);
            }}
            onAddSemester={() => {
              const [season, year] = (plan.at(-1)?.name ?? goals.start).split(' ');
              const name = season === 'Fall' ? `Spring ${+year + 1}` : `Fall ${year}`;
              setPlan([...plan, { name, courses: [] }]);
              if (bySemester(name, goals.finish) > 0) setGoals({ ...goals, finish: name });
            }}
            onClear={() => { if (window.confirm('Remove every course from your plan?')) { setPlan([]); setSuggested([]); setRemoved([]); setReport(null); } }}
            onSave={saveToFile}
            shareUrl={() => `${location.origin}${location.pathname}#plan=${encodePlan(plan, taken, choices)}`}
          />
        )}
        {tab === 'explore' && (
          <ExploreView
            data={data} search={search} vectorsReady={vectorsReady} query={query} setQuery={setQuery} filters={filters} setFilters={setFilters}
            taken={takenSet} listedIn={listedIn} subjects={subjects} semesters={semesterNames} planned={planned} onPlan={setCourse} onTaken={toggleTaken}
          />
        )}
      </main>

      <footer className="wrap">
        <p>
          Student project, not affiliated with UMass Amherst. Courses and requirements come from the{' '}
          <a href="https://catalog.umass.edu/undergradguide/2026-2027/default.html">{data.edition} Guide to Undergraduate Programs</a>,
          CICS course pages and the registrar's Gen Ed list, collected {data.built}. Your choices stay on your device.
          Check SPIRE and your advisor before registering.
        </p>
      </footer>
    </>
  );
}
