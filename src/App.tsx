import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, closestCenter, TouchSensor, useSensor, useSensors,
  type Announcements, type CollisionDetection, type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { MotionConfig, motion } from 'framer-motion';
import { BookOpen, Ellipsis, FileText, Link2, ListChecks, Menu, RotateCcw, Search, Sparkles, SquareKanban, Trash2, TriangleAlert, Undo2, UserRound, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board, CardFace, TAKEN } from './components/Board';
import { CATALOG_START, CatalogView } from './components/CatalogView';
import { CourseDrawer } from './components/CourseDrawer';
import { ProfileView } from './components/ProfileView';
import { RequirementsView } from './components/RequirementsView';
import { SaveWork } from './components/SaveWork';
import { SearchPanel } from './components/SearchPanel';
import { Sidebar } from './components/Sidebar';
import { Bone, Button, CloseButton, cn, ResultBones, Sheet, SPRING, Toast, useMedia } from './components/ui';
import { programName } from './lib/explain';
import { creditRange, previewMove, showCredits, type PlanWarning } from './lib/plan';
import { CourseSearch, type Filters } from './lib/search';
import type { CatalogData, Program } from './lib/types';
import { useNav, type View } from './lib/useNav';
import { load, usePlanner } from './lib/usePlanner';
import { useStored } from './lib/useStored';

const VIEWS: [View, string, LucideIcon][] = [['plan', 'Plan', SquareKanban], ['requirements', 'Requirements', ListChecks], ['courses', 'All courses', BookOpen], ['profile', 'Profile', UserRound]];
const MAC = /Mac|iPhone|iPad/.test(navigator.userAgent);

export function App() {
  const [loaded, setLoaded] = useState<{ data: CatalogData; programs: Program[]; search: CourseSearch } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Promise.all([load<CatalogData>('courses'), load<Program[]>('programs')])
      .then(([data, programs]) => setLoaded({ data, programs, search: new CourseSearch(data.courses, data.subjects) }))
      .catch(() => setFailed(true));
  }, []);
  if (failed)
    return <main className="grid h-full place-content-center px-6 text-center"><h1 className="text-lg font-semibold">The course list didn't load</h1><p className="text-soft">Check your connection and reload the page.</p></main>;
  return <MotionConfig reducedMotion="user">{loaded ? <Workspace {...loaded} /> : <Loading />}</MotionConfig>;
}

const Loading = () => (
  <main className="flex h-full" aria-busy="true" aria-label="Loading courses">
    <div className="hidden w-68 border-r border-line bg-surface p-4 lg:grid lg:content-start lg:gap-4">{[0, 1, 2].map((i) => <Bone key={i} className="h-11 w-full" />)}</div>
    <div className="flex flex-1 gap-3 overflow-hidden p-4 pt-20">{[0, 1, 2, 3].map((i) => <div key={i} className="w-64 shrink-0"><ResultBones count={4} /></div>)}</div>
  </main>
);

function Workspace({ data, programs: programList, search }: { data: CatalogData; programs: Program[]; search: CourseSearch }) {
  const p = usePlanner(data, programList, search);
  const { byCode, taken, takenSet, planned, board, goals, statuses, genEd } = p;
  const wide = useMedia('(min-width: 1024px)');

  const nav = useNav(p.planned.size || p.choices.length ? 'plan' : 'profile');
  const { view, trail, push, closeCourse } = nav;
  const [collapsed, setCollapsed] = useStored('collapsed', false);
  const [menu, setMenu] = useState(false);
  /** Search is a panel beside the board on wide screens, and a page of its own on phones. */
  const [panelOpen, setPanelOpen] = useState(false);
  const finding = wide ? panelOpen : nav.finding;
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const [target, setTarget] = useState('');
  const [focus, setFocus] = useState('');
  const [catalog, setCatalog] = useState(CATALOG_START);
  const [toast, setToastNow] = useState<{ text: string; undo?: boolean; step?: number }>({ text: '' });
  // Undo only belongs to the change the message is about, so remember which one that was.
  const setToast = (text: string, undo = false) => setToastNow({ text, undo, step: p.step.current });
  const [drag, setDrag] = useState<{ code: string; from?: string; previews: Map<string, PlanWarning[]> } | null>(null);
  const [dropped, setDropped] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const center = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toast.text) return;
    const timer = setTimeout(() => setToastNow({ text: '' }), toast.undo ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const find = useCallback((semester = '') => {
    setTarget(semester);
    if (matchMedia('(min-width: 1024px)').matches) setPanelOpen(true);
    else push({ finding: true });
    setMenu(false);
    // The panel has to be on the page before its box can take focus.
    setTimeout(() => input.current?.focus({ preventScroll: true }), 60);
  }, [push]);
  const undo = () => { p.undo(); setToast('Undone'); };
  const undoNow = useRef(undo);
  undoNow.current = undo;
  const canUndo = useRef(p.canUndo);
  canUndo.current = p.canUndo;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        closeCourse();
        find();
      }
      // Typing has its own undo.
      const typing = (e.target as HTMLElement).closest('textarea, input:not([type=checkbox])');
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && canUndo.current) {
        e.preventDefault();
        undoNow.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [find, closeCourse]);
  useEffect(() => {
    if (!more) return;
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('[data-more]')) setMore(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [more]);

  const go = (next: View, section = '') => {
    push({ view: next, trail: [], finding: false });
    setMenu(false);
    setFocus('');
    if (next !== 'plan' && !section) center.current?.scrollTo(0, 0);
    if (section) setTimeout(() => (next === 'profile' ? document.getElementById(`profile-${section}`)?.scrollIntoView({ block: 'start' }) : setFocus(section)), 0);
  };
  const open = useCallback((code: string) => push({ trail: [code] }), [push]);
  const move = (code: string, to: string) => {
    p.move(code, to);
    setDropped('');
    setToast(to === TAKEN ? `${code} marked as completed` : to ? `${code} is in ${to}` : `${code} removed`, true);
  };

  // Drag and drop
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: nextColumn, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  );
  const collide: CollisionDetection = useCallback((args) => {
    const at = args.pointerCoordinates;
    if (!at) return closestCenter(args);
    // Columns scrolled out of sight sit under the side panels, so only count the visible board.
    const box = boardRef.current?.getBoundingClientRect();
    return box && at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom ? pointerWithin(args) : [];
  }, []);
  const startDrag = (code: string, from?: string) => {
    const previews = new Map(board.map((s) => [s.name, previewMove(board, taken, byCode, goals.maxCredits, code, s.name)]));
    setDropped('');
    setDrag({ code, from, previews: previews.set(TAKEN, []) });
  };
  const announce = (id: unknown, over?: string) => {
    const code = String(id).split(':')[1];
    if (!over) return `${code} is not over a semester.`;
    const issues = drag?.previews.get(over) ?? [];
    return `${code} over ${over === TAKEN ? 'Completed' : over}. ${issues.length ? issues.map((w) => `${w.code ?? w.semester} ${w.text}`).join('. ') : 'No problems.'}`;
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${String(active.id).split(':')[1]}. Use the left and right arrow keys to choose a semester.`,
    onDragOver: ({ active, over }) => announce(active.id, over?.id as string),
    onDragEnd: ({ active, over }) => `${String(active.id).split(':')[1]} ${over ? `dropped in ${over.id === TAKEN ? 'Completed' : over.id}` : 'put back'}.`,
    onDragCancel: ({ active }) => `${String(active.id).split(':')[1]} put back.`,
  };

  const credits = useMemo(() => ({ taken: creditRange(taken, byCode)[0], planned: creditRange([...planned.keys()], byCode)[0] }), [taken, planned, byCode]);
  const unpublished = statuses.filter((s) => !s.rows.length).map((s) => programName(s.program));
  const semesters = board.map((s) => s.name);
  const code = trail.at(-1);
  const course = code ? byCode.get(code) : undefined;
  // Keep the last course on screen while the drawer slides away.
  const shown = useRef(course);
  if (course) shown.current = course;
  const showing = course ?? shown.current;

  const share = async () => {
    const url = p.shareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setToast('Link copied');
    } catch {
      window.prompt('Copy this link', url);
    }
  };
  const savePdf = () => {
    setToast('Making your PDF');
    p.exportPdf().then((name) => setToast(`Downloaded ${name}`), () => setToast('The PDF couldn\u2019t be made. Check your connection and try again.'));
  };
  const build = () => {
    setDropped('');
    const first = !planned.size;
    p.build();
    go('plan');
    setToast(first ? 'Your plan is ready. Drag a course to move it, or open it for details.' : 'Plan updated', !first);
  };
  const tryExample = () => { p.tryExample(); setToast(''); go('plan'); };
  const startOwn = () => { p.startOver(); go('profile'); };

  const sidebar = (sheet: boolean) => (
    <Sidebar
      collapsed={!sheet && collapsed} onCollapse={sheet ? undefined : () => setCollapsed(!collapsed)} statuses={statuses} genEd={genEd} taken={taken}
      credits={credits} goals={goals} wholeDegree={p.wholeDegree} onProgram={(id) => go('requirements', id)} onProfile={(section) => go('profile', section)}
    />
  );
  const panel = (
    <SearchPanel
      data={data} byCode={byCode} search={search} vectorsReady={p.vectorsReady} query={query} setQuery={setQuery} filters={filters} setFilters={setFilters}
      interests={goals.interests} taken={takenSet} planned={planned} listedIn={p.listedIn} subjects={p.subjects} semesters={semesters}
      choices={p.choices} programs={p.programs} matched={p.matched} target={semesters.includes(target) ? target : ''} onTarget={setTarget}
      onAdd={move} onOpen={open} onClose={() => { if (wide) setPanelOpen(false); else nav.back(); setTarget(''); }} inputRef={input}
    />
  );
  const warnings = p.warnings.length;
  const hasCourses = p.codes.length > 0;

  return (
    <DndContext
      sensors={sensors} collisionDetection={collide} autoScroll={{ acceleration: wide ? 10 : 3, threshold: { x: 0.12, y: 0.12 } }} accessibility={{ announcements, screenReaderInstructions: { draggable: 'Press Enter for details, or Space to pick up this course and move it to another semester.' } }}
      onDragStart={({ active }) => startDrag(active.data.current!.code, active.data.current!.from)}
      onDragCancel={() => setDrag(null)}
      onDragEnd={({ active, over }) => {
        const { code: moved, from } = active.data.current!;
        setDrag(null);
        if (!over || over.id === from) return;
        move(moved, String(over.id));
        setDropped(moved);
      }}
    >
      <div className="flex h-dvh flex-col">
        <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line bg-surface px-3">
          <Button look="ghost" className="lg:hidden" icon={<Menu size={17} />} aria-label="Open programs and progress" onClick={() => setMenu(true)} />
          <h1 className="text-[13.5px] font-semibold tracking-tight">
            <button onClick={() => go(planned.size ? 'plan' : 'profile')} className="flex items-center gap-2 rounded-md">
            <span className="grid size-6.5 place-items-center rounded-md bg-accent font-mono text-[11px] text-white" aria-hidden="true">UM</span>
            <span className="hidden sm:inline">Course Recommender</span><span className="sr-only sm:hidden">Course Recommender</span>
            </button>
          </h1>
          <button
            onClick={() => find()} aria-label="Search courses" aria-keyshortcuts="Meta+K Control+K"
            className="mx-auto flex h-8.5 w-full max-w-md min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas px-3 text-[13px] text-faint transition-colors hover:border-faint/60"
          >
            <Search size={14} className="shrink-0" /><span className="truncate">Search by interest or course code</span>
            <kbd className="ml-auto hidden rounded border border-line bg-surface px-1.5 font-mono text-[10.5px] sm:inline">{MAC ? '\u2318K' : 'Ctrl K'}</kbd>
          </button>
          {p.canUndo && <Button look="ghost" icon={<Undo2 size={16} />} aria-label="Undo" title={`Undo (${MAC ? '\u2318Z' : 'Ctrl+Z'})`} onClick={undo} />}
          {(p.choices.length > 0 || planned.size > 0) && (
            <Button look="primary" icon={<Sparkles size={14} />} onClick={build} aria-label={planned.size ? 'Rebuild plan' : 'Build my plan'}>
              <span className="hidden sm:inline">{planned.size ? 'Rebuild plan' : 'Build my plan'}</span>
            </Button>
          )}
          <div className="relative" data-more onKeyDown={(e) => e.key === 'Escape' && setMore(false)}>
            <Button look="ghost" icon={<Ellipsis size={17} />} aria-label="More" aria-expanded={more} onClick={() => setMore(!more)} />
            {more && (
              <div className="absolute top-full right-0 z-30 mt-1 grid w-52 rounded-xl border border-line bg-surface p-1 shadow-xl">
                {([
                  [FileText, 'Download plan (PDF)', savePdf, !hasCourses],
                  [Link2, 'Copy share link', () => void share(), !planned.size],
                  [Trash2, 'Clear plan', () => { p.clearPlan(); setToast('Plan cleared', true); }, !planned.size],
                  [RotateCcw, 'Start over', () => { startOwn(); setToast('Everything was cleared', true); }, p.isEmpty],
                ] as const).map(([Icon, label, act, off]) => (
                  <Button key={label} look="ghost" className="!justify-start" icon={<Icon size={14} />} disabled={off} onClick={() => { setMore(false); act(); }}>{label}</Button>
                ))}
              </div>
            )}
          </div>
        </header>

        {p.shared && (
          <div role="status" className="flex flex-wrap items-center gap-3 border-b border-tint-line bg-tint px-4 py-2.5">
            <p className="flex-1 basis-80 text-[13px]">This link contains a shared plan with {p.shared.plan.reduce((n, s) => n + s.courses.length, 0)} courses. Opening it replaces the plan and programs saved in this browser.</p>
            <Button look="primary" onClick={() => { p.openShared(); go('plan'); }}>Open shared plan</Button>
            <Button onClick={p.dismissShared}>Keep mine</Button>
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          <motion.aside aria-label="Programs and progress" className="hidden shrink-0 overflow-hidden border-r border-line bg-surface lg:block" initial={false} animate={{ width: collapsed ? 64 : 272 }} transition={SPRING}>
            <div className="h-full" style={{ width: collapsed ? 64 : 272 }}>{wide && sidebar(false)}</div>
          </motion.aside>

          <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <nav aria-label="Views" className="flex rounded-lg bg-sunken p-0.5">
                {VIEWS.map(([id, label, Icon]) => (
                  <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)} className={cn('relative flex h-7.5 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors', view === id ? 'text-ink' : 'text-soft hover:text-ink')}>
                    {view === id && <motion.span layoutId="view" className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={SPRING} />}
                    <Icon size={14} className="relative max-sm:hidden" /><span className="relative">{label}</span>
                  </button>
                ))}
              </nav>
              {view === 'plan' && planned.size > 0 && (
                <p className="flex items-center gap-1 text-[12.5px] text-soft">
                  <span className="font-mono">{showCredits(creditRange([...taken, ...planned.keys()], byCode))}</span> credits in total
                  {warnings > 0 && <span className="ml-2 inline-flex items-center gap-1 font-medium text-warn"><TriangleAlert size={13} />{warnings} {warnings === 1 ? 'thing' : 'things'} to check</span>}
                </p>
              )}
              {view === 'plan' && hasCourses && <Button className="sm:ml-auto" icon={<FileText size={14} />} onClick={savePdf}>Download PDF</Button>}
            </div>

            {view === 'plan' && (
              <>
                <Notes p={p} unpublished={unpublished} onProfile={() => go('profile', 'timeline')} onBuild={build} onExample={tryExample} onStart={() => go('profile')} onStartOwn={startOwn} onFind={() => find()} />
                <Board
                  boardRef={boardRef} plan={board} taken={taken} byCode={byCode} warnings={p.warnings} reasons={p.reasons} doubles={p.doubles} maxCredits={goals.maxCredits}
                  drag={drag} dropped={dropped} onOpen={open} room={p.room} onAdd={find} onAddTaken={() => go('profile', 'taken')} onAddSemester={p.addSemester} onRemoveSemester={p.removeSemester}
                />
              </>
            )}
            {view !== 'plan' && (
              <div ref={center} className="min-h-0 flex-1 overflow-y-auto pt-2">
                {view === 'courses' ? (
                  <CatalogView data={data} state={catalog} onState={setCatalog} taken={takenSet} planned={planned} listedIn={p.listedIn} semesters={semesters} onAdd={move} onOpen={open} />
                ) : view === 'requirements' ? (
                  <RequirementsView
                    statuses={statuses} wholeDegree={p.wholeDegree} genEd={genEd} byCode={byCode} taken={takenSet} planned={planned} focus={focus} onToggleTaken={p.toggleTaken} onOpen={open}
                    onFind={(row) => { setFilters({ requirement: row }); setQuery(''); find(); }} onProfile={() => go('profile')}
                  />
                ) : (
                  <>
                    {p.isEmpty && (
                      <div className="mx-auto mb-6 max-w-3xl px-4">
                        <h2 className="text-2xl font-semibold tracking-tight text-balance">Plan your UMass degree</h2>
                        <p className="mt-1.5 max-w-prose text-soft">Pick your majors and minors, then get a semester-by-semester plan you can change. Just looking? <Button look="link" className="!text-[14px]" onClick={tryExample}>Try it with an example student</Button></p>
                      </div>
                    )}
                    <ProfileView
                      programs={programList} choices={p.choices} onChoices={p.setChoices} courses={data.courses} byCode={byCode} taken={taken}
                      onToggleTaken={p.toggleTaken} onAddTaken={p.addTaken} goals={goals} onGoals={p.setGoals} hasPlan={planned.size > 0} onBuild={build}
                    >
                      <SaveWork isEmpty={p.isEmpty} hasCourses={hasCourses} onPdf={savePdf} onSave={p.saveToFile} onRead={p.readFile} onOpen={p.open} />
                    </ProfileView>
                    <p className="mx-auto max-w-3xl px-4 pb-8 text-[12px] text-faint">
                      Student project, not affiliated with UMass Amherst. Courses and requirements come from the{' '}
                      <a href="https://catalog.umass.edu/undergradguide/2026-2027/default.html" target="_blank" rel="noreferrer">{data.edition} Guide to Undergraduate Programs</a>,
                      CICS course pages and the registrar's Gen Ed list, collected {data.built}. Your choices stay on your device. Check SPIRE and your advisor before registering.
                    </p>
                  </>
                )}
              </div>
            )}
          </main>

          {wide && (
            <motion.aside
              aria-label="Course search" className="shrink-0 overflow-hidden border-l border-line bg-canvas" inert={!finding}
              initial={false} animate={{ width: finding ? 376 : 0, borderLeftWidth: finding ? 1 : 0 }} transition={SPRING}
            >
              <div className="h-full w-[376px]">{panel}</div>
            </motion.aside>
          )}
        </div>
      </div>

      <Sheet open={menu && !wide} onClose={() => setMenu(false)} side="left" label="Programs and progress" className="w-80">
        <div className="flex justify-end px-2 pt-2"><CloseButton onClick={() => setMenu(false)} /></div>{sidebar(true)}
      </Sheet>
      {!wide && <Sheet open={finding} onClose={nav.back} side="right" label="Course search" className="w-full !bg-canvas sm:w-[420px]">{panel}</Sheet>}
      <Sheet open={!!course} onClose={closeCourse} side="right" label={showing ? `${showing.code} ${showing.title}` : 'Course'} className="w-full sm:w-[560px]">
        {showing && (
          <CourseDrawer
            course={showing} byCode={byCode} links={p.links} taken={takenSet} plan={board} planned={planned} buckets={p.buckets(showing.code)} hasPrograms={statuses.length > 0}
            reasons={p.reasons.get(showing.code) ?? []} issues={p.warnings.filter((w) => w.code === showing.code).map((w) => w.text)} swaps={p.swapsFor(showing.code)}
            genEdNames={data.genEd} semesters={semesters} canGoBack={trail.length > 1} onBack={nav.back} onClose={closeCourse}
            onOpen={(next) => push({ trail: [...trail, next] })} onMove={move}
            onSwap={(from, to) => { p.swap(from, to); nav.replace({ trail: [...trail.slice(0, -1), to] }); setToast(`Swapped ${from} for ${to}`, true); }}
          />
        )}
      </Sheet>
      <DragOverlay dropAnimation={null}>
        {drag && byCode.has(drag.code) && <CardFace floating course={byCode.get(drag.code)!} doubles={p.doubles.get(drag.code) ?? []} issues={[]} />}
      </DragOverlay>
      <Toast text={toast.text} onUndo={toast.undo && toast.step === p.step.current ? undo : undefined} />
    </DndContext>
  );
}

/** Left and right arrows jump a picked-up course from column to column. */
const nextColumn: KeyboardCoordinateGetter = (event, { context: { droppableRects, over, active, collisionRect } }) => {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[event.code];
  if (!by) return undefined;
  event.preventDefault();
  const columns = [...droppableRects].sort((a, b) => a[1].left - b[1].left);
  const at = columns.findIndex(([id]) => id === (over?.id ?? active?.data.current?.from));
  const next = columns[Math.max(0, Math.min(columns.length - 1, at + by))]?.[1];
  return next && { x: next.left + 8, y: next.top + next.height / 2 - (collisionRect?.height ?? 0) / 2 };
};

/** Things the student should know about the plan as a whole. */
function Notes({ p, unpublished, onProfile, onBuild, onExample, onStart, onStartOwn, onFind }: {
  p: ReturnType<typeof usePlanner>; unpublished: string[]; onProfile: () => void; onBuild: () => void; onExample: () => void; onStart: () => void; onStartOwn: () => void; onFind: () => void;
}) {
  const { report, byCode, planned, choices, removed } = p;
  const note = 'mx-4 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border px-3.5 py-2.5 text-[13px]';
  const amber = cn(note, 'border-warn-line bg-warn-soft');
  return (
    <>
      {p.example && (
        <div className={cn(note, 'border-tint-line bg-tint')}>
          <p className="flex-1 basis-64"><b className="font-semibold">This is an example student</b> in Computer Science with a Mathematics minor. Click or drag anything to try it.</p>
          <Button look="primary" onClick={onStartOwn}>Start my own plan</Button>
        </div>
      )}
      {p.finished.map((s) => (
        <div key={s.name} className={cn(note, 'border-ok-line bg-ok-soft')}>
          <p className="flex-1 basis-64"><b className="font-semibold">{s.name} is over.</b> Did you finish {s.courses.length === 1 ? s.courses[0] : `these ${s.courses.length} courses`}? If you dropped one, move it first.</p>
          <Button onClick={() => p.finishSemester(s)}>Mark as completed</Button>
        </div>
      ))}
      {p.stale && (
        <div className={cn(note, 'border-tint-line bg-tint')}>
          <p className="flex-1 basis-64"><b className="font-semibold">Your plan is out of date.</b> You changed your programs, interests or timeline after building it.</p>
          <Button look="primary" onClick={onBuild}>Update my plan</Button>
        </div>
      )}
      {!planned.size && (
        <div className={cn(note, 'border-tint-line bg-tint')}>
          <p className="flex-1 basis-64">{choices.length ? 'Your semesters are empty. Build a plan from your programs and interests, or add courses yourself.' : 'Pick your majors and minors to get a plan. Not sure yet? Start with Gen Eds and courses that match your interests.'}</p>
          {choices.length ? <Button look="primary" onClick={onBuild}>Build my plan</Button> : <><Button look="primary" onClick={onStart}>Pick my programs</Button><Button onClick={onBuild}>I'm undecided</Button>{p.isEmpty && <Button onClick={onExample}>Try an example</Button>}</>}
        </div>
      )}
      {!!report?.leftOver.length && planned.size > 0 && (
        <div className={amber}>
          <p className="flex-1 basis-64"><b className="font-semibold">{report.leftOver.length === 1 ? "One course doesn't" : `${report.leftOver.length} courses don't`} fit before your last semester:</b> {report.leftOver.map((c) => `${c} ${byCode.get(c)?.title ?? ''}`).join('; ')}.</p>
          <Button onClick={onProfile}>Change my timeline</Button>
        </div>
      )}
      {!!report?.unfilled.length && planned.size > 0 && <div className={amber}><p><b className="font-semibold">Choose these yourself:</b> {report.unfilled.join('; ')}.</p></div>}
      {unpublished.length > 0 && <div className={amber}><p><b className="font-semibold">Not in this plan:</b> courses for {unpublished.join(' and ')}. The guide doesn't list them, so ask the department what to add.</p></div>}
      {p.freeLeft >= 3 && (
        <p className="mx-4 mb-3 text-[12.5px] text-soft">
          {choices.length ? 'Your requirements leave' : 'This leaves'} <b className="font-medium text-ink">{p.freeLeft} credits for you to choose</b>{choices.length ? ', such as electives, a minor or a second major' : ', with room for a major once you pick one'}. A degree needs 120. <Button look="link" className="!text-[12.5px]" onClick={onFind}>Find electives</Button>
        </p>
      )}
      {removed.length > 0 && planned.size > 0 && (
        <p className="mx-4 mb-3 text-[12.5px] text-soft">
          Rebuilding avoids the {removed.length === 1 ? 'course' : `${removed.length} courses`} you removed. <Button look="link" className="!text-[12.5px]" onClick={p.allowRemoved}>Allow {removed.length === 1 ? 'it' : 'them'} again</Button>
        </p>
      )}
    </>
  );
}
