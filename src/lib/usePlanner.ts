import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { explainPlan, programName } from './explain';
import { linkCourses } from './graph';
import { bucketsFor, doubleCounts } from './overlap';
import type { PdfCourse } from './planPdf';
import { bySemester, checkPlan, creditRange, currentSemester, decodePlan, DEGREE_CREDITS, electiveRoom, encodePlan, moveCourse, nextSemesters, readChoices, semestersBetween, showCredits, type Semester } from './plan';
import { buildPlan, candidates } from './planner';
import { IN_MAJOR, isOpen, matchAll, matchGenEd, type Row } from './requirements';
import { currentGoals, download, fileDate, readSave, saveName, writeSave, type Saved } from './saveFile';
import { Vectors, type CourseSearch } from './search';
import type { CatalogData, Choice, Goals, Program } from './types';
import { useStored } from './useStored';

const upcoming = nextSemesters(new Date(), 8);
const current = currentSemester(new Date());
/** Four years at most, ending in spring like most degrees do. */
const lastSpring = upcoming.findLast((s) => s.startsWith('Spring'))!;
const defaultGoals: Goals = { interests: [], start: upcoming[0], finish: lastSpring, maxCredits: 17 };
const UNDO_STEPS = 30;

export async function load<T>(name: string): Promise<T> {
  const response = await fetch(`./data/${name}.json`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
}

/** Everything the student chose, what follows from it, and the ways to change it. */
export function usePlanner(data: CatalogData, programList: Program[], search: CourseSearch) {
  const [choices, setChoicesNow] = useStored<Choice[]>('programs', []);
  const [taken, setTaken] = useStored<string[]>('taken', []);
  const [goals, setGoalsNow] = useStored<Goals>('goals', defaultGoals);
  const [plan, setPlan] = useStored<Semester[]>('plan', []);
  /** Courses the planner added, which a rebuild may replace. Everything else in the plan is the student's own. */
  const [suggested, setSuggested] = useStored<string[]>('suggested', []);
  const [removed, setRemoved] = useStored<string[]>('removed', []);
  const [report, setReport] = useStored<{ leftOver: string[]; unfilled: string[] } | null>('report', null);
  /** What the plan was built from, to tell when it's out of date. */
  const [basis, setBasis] = useStored<string>('basis', '');
  const [example, setExample] = useStored('example', false);
  const [past, setPast] = useState<(Saved & { report: typeof report; basis: string; example: boolean })[]>([]);
  const [shared, setShared] = useState<NonNullable<ReturnType<typeof decodePlan>> | null>(null);
  const [vectorsReady, setVectorsReady] = useState(!!search.vectors);

  const byCode = useMemo(() => new Map(data.courses.map((c) => [c.code, c])), [data]);
  const programs = useMemo(() => new Map(programList.map((p) => [p.id, p])), [programList]);
  const links = useMemo(() => linkCourses(data.courses, byCode), [data, byCode]);

  // Word vectors are the largest file. Keyword search works until they arrive.
  useEffect(() => {
    load<ConstructorParameters<typeof Vectors>[0]>('vectors')
      .then((v) => {
        search.vectors = new Vectors(v);
        setVectorsReady(true);
      })
      .catch(() => undefined);
  }, [search]);

  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const match = location.hash.match(/^#plan=(.+)$/);
    if (match) setShared(decodePlan(match[1], byCode, programs));
    // The first version saved a single program under another key.
    let old: unknown = null;
    try {
      old = JSON.parse(localStorage.getItem('program') ?? 'null');
      localStorage.removeItem('program');
    } catch { /* storage is blocked */ }
    setChoicesNow((saved) => readChoices(saved.length ? saved : old, programs));
    // Drop anything a catalog update removed, and empty semesters that have passed.
    setTaken((list) => list.filter((c) => byCode.has(c)));
    setPlan((list) => list.map((s) => ({ ...s, courses: s.courses.filter((c) => byCode.has(c)) })).filter((s) => s.courses.length || bySemester(s.name, current) >= 0));
    setGoalsNow((g) => currentGoals(g, current));
  }, [byCode, programs, setChoicesNow, setTaken, setPlan, setGoalsNow]);

  /** Keep a copy of everything before a change, so it can be undone. */
  const step = useRef(0);
  const remember = () => {
    step.current++;
    setPast((old) => [...old, { choices, taken, goals, plan, suggested, removed, report, basis, example }].slice(-UNDO_STEPS));
  };
  const undo = () => {
    const last = past.at(-1);
    if (!last) return;
    step.current++;
    setPast(past.slice(0, -1));
    setChoicesNow(last.choices); setTaken(last.taken); setGoalsNow(last.goals); setPlan(last.plan);
    setSuggested(last.suggested); setRemoved(last.removed); setReport(last.report); setBasis(last.basis); setExample(last.example);
  };
  const setChoices = (next: Choice[]) => { remember(); setChoicesNow(next); };
  const setGoals = (next: Goals) => { remember(); setGoalsNow(next); };

  /** The semesters on the board, which exist before anything is planned. */
  const board = useMemo(
    () => (plan.length ? plan : semestersBetween(goals.start, goals.finish).map((name): Semester => ({ name, courses: [] }))),
    [plan, goals.start, goals.finish],
  );
  const takenSet = useMemo(() => new Set(taken), [taken]);
  const planned = useMemo(() => new Map(plan.flatMap((s) => s.courses.map((c) => [c, s.name] as const))), [plan]);
  const codes = useMemo(() => [...new Set([...taken, ...planned.keys()])], [taken, planned]);
  const matched = useMemo(() => {
    const statuses = matchAll(choices, programs, codes, byCode);
    return { statuses, genEd: matchGenEd(codes, byCode, statuses) };
  }, [choices, programs, codes, byCode]);
  const { statuses, genEd } = matched;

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
  const interest = useMemo(() => search.interestScores(goals.interests.join(',')), [search, goals.interests, vectorsReady]);
  const eachInterest = useMemo(() => new Map(goals.interests.map((i) => [i, search.interestScores(i)])), [search, goals.interests, vectorsReady]);
  const reasons = useMemo(
    () => explainPlan([...planned.keys()], taken, statuses, genEd, eachInterest, byCode),
    [planned, taken, statuses, genEd, eachInterest, byCode],
  );
  const warnings = useMemo(() => checkPlan(board, taken, byCode, goals.maxCredits), [board, taken, byCode, goals.maxCredits]);
  const buckets = useCallback(
    (code: string) => bucketsFor(code, codes, choices, programs, byCode, matched),
    [codes, choices, programs, byCode, matched],
  );
  const doubles = useMemo(() => new Map(codes.map((c) => [c, doubleCounts(buckets(c))])), [codes, buckets]);

  const setTakenCourse = useCallback((code: string, done: boolean) => {
    setTaken((old) => (done ? (old.includes(code) ? old : [...old, code]) : old.filter((c) => c !== code)));
  }, [setTaken]);

  /** Put a course in a semester, mark it as taken, or with '' take it out. */
  const move = useCallback((code: string, to: string) => {
    const done = to === 'taken';
    setTakenCourse(code, done);
    setPlan((old) => {
      const list = old.length || done || !to ? old : semestersBetween(goals.start, goals.finish).map((name) => ({ name, courses: [] }));
      const known = done || !to || list.some((s) => s.name === to);
      return moveCourse(known ? list : [...list, { name: to, courses: [] }].sort((a, b) => bySemester(a.name, b.name)), code, done ? '' : to);
    });
    // Once the student moves or removes a course, it's their decision.
    setSuggested((old) => old.filter((c) => c !== code));
    setRemoved((old) => [...old.filter((c) => c !== code), ...(to ? [] : [code])]);
  }, [setTakenCourse, setPlan, setSuggested, setRemoved, goals.start, goals.finish]);

  const toggleTaken = (code: string) => {
    remember();
    if (takenSet.has(code)) setTakenCourse(code, false);
    else move(code, 'taken');
  };

  const swap = (from: string, to: string) => {
    remember();
    setPlan((old) => old.map((s) => ({ ...s, courses: s.courses.map((c) => (c === from ? to : c)) })));
    setSuggested((old) => old.filter((c) => c !== from));
    setRemoved((old) => [...old.filter((c) => c !== from && c !== to), from]);
  };
  const swapsFor = (code: string) => {
    const row = planned.has(code) ? reasons.get(code)?.find((r) => r.row)?.row : undefined;
    if (!row) return [];
    const others = codes.filter((c) => c !== code);
    const open = [...statuses.flatMap((s) => s.rows), ...genEd].filter((r) => isOpen(r) || r.key === row.key);
    return candidates(row, data.courses, byCode, new Set(others), interest, open, subjects).filter((c) => c.code !== code).slice(0, 5);
  };

  const signature = (c: Choice[], g: Goals) => JSON.stringify([c.map((x) => [x.id, x.option]), g.interests, g.start, g.finish, g.maxCredits]);
  const layOut = (from: Saved) => {
    setBasis(signature(from.choices, from.goals));
    const auto = new Set(from.suggested);
    const own = from.plan.map((s) => ({ ...s, courses: s.courses.filter((c) => !auto.has(c)) }));
    const names = [...new Set([...semestersBetween(from.goals.start, from.goals.finish), ...own.filter((s) => s.courses.length).map((s) => s.name)])].sort(bySemester);
    const semesters = names.map((name) => own.find((s) => s.name === name) ?? { name, courses: [] });
    const kept = new Set(semesters.flatMap((s) => s.courses));
    const result = buildPlan({
      courses: data.courses, programs, choices: from.choices, taken: from.taken, semesters, maxCredits: from.goals.maxCredits,
      interest: search.interestScores(from.goals.interests.join(',')), avoid: new Set(from.removed),
    });
    setPlan(result.semesters);
    setSuggested(result.semesters.flatMap((s) => s.courses).filter((c) => !kept.has(c)));
    setReport({
      leftOver: result.leftOver,
      unfilled: result.unfilled.map((r: Row) => `${r.label} (${programs.has(r.programId) ? programName(programs.get(r.programId)!) : 'Gen Ed'})`),
    });
  };

  const open = (s: Saved) => {
    remember();
    setChoicesNow(s.choices); setTaken(s.taken); setGoalsNow(s.goals); setPlan(s.plan);
    setSuggested(s.suggested); setRemoved(s.removed); setReport(null); setBasis(''); setExample(false);
  };
  const build = () => { remember(); layOut({ choices, taken, goals, plan, suggested, removed }); };
  const startOver = () => open({ choices: [], taken: [], goals: defaultGoals, plan: [], suggested: [], removed: [] });

  /** A made-up student, so there's something to try before entering anything. */
  const tryExample = () => {
    const pick = (name: string, kind: string) => programList.filter((p) => p.name === name && p.kind === kind).map((p) => ({ id: p.id, option: 0 }));
    const example: Saved = {
      choices: [...pick('Computer Science', 'Major'), ...pick('Mathematics', 'Minor')],
      taken: ['CICS 110', 'CICS 160', 'MATH 131', 'ENGLWRIT 112', 'ECON 103'].filter((c) => byCode.has(c)),
      goals: { interests: ['Machine learning', 'Optimization'], start: upcoming[0], finish: lastSpring, maxCredits: 17 },
      plan: [], suggested: [], removed: [],
    };
    open(example);
    layOut(example);
    setExample(true);
  };

  /** Minors and associate programs alone don't say what a whole bachelor's degree needs. */
  const wholeDegree = !statuses.length || statuses.some((s) => s.program.kind === 'Major');
  const room = useMemo(() => (wholeDegree && planned.size ? electiveRoom(board, taken, byCode, goals.maxCredits) : new Map<string, number>()), [wholeDegree, planned, board, taken, byCode, goals.maxCredits]);
  const freeLeft = wholeDegree && planned.size ? Math.max(0, DEGREE_CREDITS - creditRange([...new Set([...codes, ...(report?.leftOver ?? [])])], byCode)[0]) : 0;
  /** Semesters that are over but still in the plan. */
  const finished = board.filter((s) => s.courses.length && bySemester(s.name, current) < 0);

  /** Download the plan as a PDF to read, print or give to an advisor. */
  const exportPdf = async () => {
    const line = (code: string): PdfCourse => {
      const counted = buckets(code).filter((b) => b.state === 'counts');
      const majors = [...new Set(counted.filter((b) => b.owner !== 'Gen Ed').map((b) => b.owner))];
      const general = counted.filter((b) => b.owner === 'Gen Ed').map((b) => b.label);
      const counts = [...majors, ...(general.length ? [`Gen Ed (${general.join(', ')})`] : [])].join(', ');
      const course = byCode.get(code)!;
      return { code, title: course.title, credits: showCredits(course.credits), counts: counts || reasons.get(code)?.[0]?.text || 'Elective' };
    };
    const sum = (list: string[]) => showCredits(creditRange(list, byCode));
    const { savePlanPdf } = await import('./planPdf');
    const name = `course-plan-${fileDate(new Date())}.pdf`;
    await savePlanPdf(name, {
      programs: statuses.map((s) => programName(s.program) + (s.program.options ? ` (${s.program.options[s.option]})` : '')),
      made: new Date().toLocaleDateString('en-US', { dateStyle: 'long' }),
      credits: sum(codes),
      completed: { credits: `${sum(taken)} credits`, courses: taken.map(line) },
      semesters: plan.map((s) => ({ name: s.name, credits: `${sum(s.courses)} credits`, courses: s.courses.map(line) })),
      open: [
        ...statuses.flatMap((s) => s.rows.filter(isOpen).map((r) => {
          const left = 'need' in r.rule ? r.rule.of?.filter((c) => !r.filled.includes(c)) ?? [] : [];
          return `${programName(s.program)}: ${r.label || (left.length ? left.join(', ') : r.section)}`;
        })),
        ...(wholeDegree ? genEd.filter((r) => isOpen(r) && !('gen' in r.rule && IN_MAJOR.has(r.rule.gen[0]))).map((r) => `Gen Ed: ${r.label}`) : []),
        ...(freeLeft > 0 ? [`${freeLeft} credits of free electives, to reach the 120 a degree needs`] : []),
      ],
      warnings: warnings.map((w) => `${w.semester}: ${w.code ? `${w.code} ${w.text}` : w.text.replace(/^is /, '')}`),
    });
    return name;
  };

  const addSemester = () => {
    const [season, year] = board.at(-1)!.name.split(' ');
    const name = season === 'Fall' ? `Spring ${+year + 1}` : `Fall ${year}`;
    remember();
    setPlan([...board, { name, courses: [] }]);
    if (bySemester(name, goals.finish) > 0) setGoalsNow({ ...goals, finish: name });
  };
  const removeSemester = (name: string) => {
    const rest = board.filter((s) => s.name !== name || s.courses.length);
    remember();
    setPlan(rest);
    if (goals.finish === name) setGoalsNow({ ...goals, finish: rest.at(-1)!.name });
  };

  return {
    data, byCode, programs, programList, links, search, vectorsReady,
    choices, setChoices, taken, takenSet, goals, setGoals, board, planned, codes, removed, report, shared,
    matched, statuses, genEd, listedIn, subjects, reasons, warnings, buckets, doubles,
    wholeDegree, room, freeLeft, finished, example, undo, canUndo: past.length > 0, step,
    stale: !!basis && planned.size > 0 && basis !== signature(choices, goals),
    move: (code: string, to: string) => { remember(); move(code, to); },
    finishSemester: (s: Semester) => {
      remember();
      s.courses.forEach((c) => move(c, 'taken'));
      setPlan((old) => old.filter((x) => x.name !== s.name));
    },
    toggleTaken, swap, swapsFor, build, open, startOver, tryExample, addSemester, removeSemester,
    addTaken: (list: string[]) => { remember(); list.filter((c) => !takenSet.has(c)).forEach((c) => move(c, 'taken')); },
    clearPlan: () => { remember(); setPlan([]); setSuggested([]); setRemoved([]); setReport(null); setBasis(''); },
    allowRemoved: () => { remember(); setRemoved([]); },
    isEmpty: !choices.length && !taken.length && !planned.size && !goals.interests.length,
    openShared: () => {
      if (!shared) return;
      remember();
      setPlan(shared.plan); setTaken(shared.taken); setChoicesNow(shared.choices);
      setSuggested([]); setRemoved([]); setReport(null); setBasis(''); setExample(false);
      setShared(null); history.replaceState(history.state, '', location.pathname);
    },
    dismissShared: () => { setShared(null); history.replaceState(history.state, '', location.pathname); },
    shareUrl: () => `${location.origin}${location.pathname}#plan=${encodePlan(plan, taken, choices)}`,
    exportPdf,
    saveToFile: () => {
      const name = saveName(new Date());
      download(name, writeSave({ choices, taken, goals, plan, suggested, removed }));
      return name;
    },
    readFile: (text: string) => readSave(text, byCode, programs, defaultGoals),
  };
}

export type Planner = ReturnType<typeof usePlanner>;
