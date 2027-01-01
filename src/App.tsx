import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, closestCenter, TouchSensor, useSensor, useSensors,
  type Announcements, type CollisionDetection, type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { MotionConfig, motion } from 'framer-motion';
import { Ellipsis, FileText, Link2, Menu, RotateCcw, Search, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board, CardFace, TAKEN } from './components/Board';
import { CATALOG_START, CatalogView } from './components/CatalogView';
import { CourseDrawer } from './components/CourseDrawer';
import { PlanNotes, planNotes } from './components/PlanNotes';
import { ProfileView } from './components/ProfileView';
import { RequirementsView } from './components/RequirementsView';
import { SaveWork } from './components/SaveWork';
import { SearchModal } from './components/SearchModal';
import { Sidebar } from './components/Sidebar';
import { Bone, Button, CloseButton, cn, ResultBones, Sheet, SPRING, Toast, useMedia, Drop, Expand } from './components/ui';
import { countStep } from './lib/analytics';
import { programName } from './lib/explain';
import { creditRange, previewMove, showCredits, type PlanWarning } from './lib/plan';
import { CourseSearch, type Filters, type Result } from './lib/search';
import type { CatalogData, Program } from './lib/types';
import { useNav, type View } from './lib/useNav';
import { load, usePlanner, type Planner } from './lib/usePlanner';
import { useStored } from './lib/useStored';

const VIEWS: [View, string][] = [['plan', 'Plan'], ['requirements', 'Requirements'], ['courses', 'All courses'], ['profile', 'Profile']];
const SIDEBAR = 240, FOLDED = 64;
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
    <div className="hidden w-60 border-r border-line bg-surface p-4 lg:grid lg:content-start lg:gap-4">{[0, 1, 2].map((i) => <Bone key={i} className="h-11 w-full" />)}</div>
    <div className="flex flex-1 gap-6 overflow-hidden p-6 pt-20">{[0, 1, 2, 3].map((i) => <div key={i} className="w-64 shrink-0"><ResultBones count={4} /></div>)}</div>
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
  const [noting, setNoting] = useState(false);
  /** The search result the open course came from. */
  const [hit, setHit] = useState<Result>();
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
    push({ finding: true });
    setMenu(false);
    setNoting(false);
    // The window has to be on the page before its box can take focus.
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
    setNoting(false);
    setFocus('');
    if (next !== 'plan' && !section) center.current?.scrollTo(0, 0);
    if (section) setTimeout(() => setFocus(section), 0);
  };
  const open = useCallback((code: string, result?: Result) => { setHit(result); push({ trail: [code] }); }, [push]);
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
    // Columns scrolled out of sight sit under the sidebar, so only count the visible board.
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
    countStep('copied-share-link');
    try {
      await navigator.clipboard.writeText(url);
      setToast('Link copied');
    } catch {
      window.prompt('Copy this link', url);
    }
  };
  const savePdf = () => {
    setToast('Making your PDF');
    p.exportPdf().then((name) => { setToast(`Downloaded ${name}`); countStep('downloaded-pdf'); }, () => setToast('The PDF couldn\u2019t be made. Check your connection and try again.'));
  };
  const build = () => {
    setDropped('');
    const first = !planned.size;
    p.build();
    countStep('built-plan');
    go('plan');
    setToast(first ? 'Your plan is ready. Drag a course to move it, or open it for details.' : 'Plan updated', !first);
  };
  const tryExample = () => { p.tryExample(); countStep('tried-example'); setToast(''); go('plan'); };
  const startOwn = () => { p.startOver(); go('profile'); };

  const sidebar = (sheet: boolean) => (
    <Sidebar
      collapsed={!sheet && collapsed} onCollapse={sheet ? undefined : () => setCollapsed(!collapsed)} statuses={statuses} genEd={genEd} taken={takenSet}
      credits={credits} wholeDegree={p.wholeDegree} onProgram={(id) => go('requirements', id)} onProfile={(section) => go('profile', section)}
    />
  );
  // Courses go where there's room, unless the student started from a column.
  const addTo = semesters.includes(target) ? target : [...p.room.keys()][0] ?? semesters[0];
  const finder = (
    <SearchModal
      data={data} byCode={byCode} search={search} vectorsReady={p.vectorsReady} query={query} setQuery={setQuery} filters={filters} setFilters={setFilters}
      interests={goals.interests} taken={takenSet} planned={planned} listedIn={p.listedIn} subjects={p.subjects} semesters={semesters}
      target={addTo} onTarget={setTarget} onAdd={move} onOpen={open} onClose={nav.back} inputRef={input}
    />
  );
  const notes = planNotes(p, unpublished, { onCourse: open, onTimeline: () => go('profile', 'timeline'), onFind: () => find() });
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
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-4">
          <Button look="ghost" className="lg:hidden" icon={<Menu size={17} />} aria-label="Open programs and progress" onClick={() => setMenu(true)} />
          <h1 className="text-[13.5px] font-semibold tracking-tight">
            <button onClick={() => go(planned.size ? 'plan' : 'profile')} className="flex items-center gap-2 rounded-md">
            <span className="grid size-6.5 place-items-center rounded-md bg-ink font-mono text-[11px] text-canvas" aria-hidden="true">UM</span>
            <span className="hidden sm:inline">Course Recommender</span><span className="sr-only sm:hidden">Course Recommender</span>
            </button>
          </h1>
          <button
            onClick={() => find()} aria-label="Search courses" aria-keyshortcuts="Meta+K Control+K"
            className="mx-auto flex h-8.5 w-full max-w-sm min-w-0 items-center gap-2 rounded-lg border border-line bg-canvas px-3 text-[13px] text-soft transition-colors hover:border-edge"
          >
            <Search size={14} className="shrink-0" /><span className="truncate">Find a course</span>
            <kbd className="ml-auto hidden rounded border border-line bg-surface px-1.5 font-mono text-[10.5px] sm:inline">{MAC ? '\u2318K' : 'Ctrl K'}</kbd>
          </button>
          {p.canUndo && <Button look="ghost" icon={<Undo2 size={16} />} aria-label="Undo" title={`Undo (${MAC ? '\u2318Z' : 'Ctrl+Z'})`} onClick={undo} />}
          {/* Profile has its own, so there's one main button on each screen. */}
          {view !== 'profile' && (p.choices.length > 0 || planned.size > 0) && (
            <Button look="primary" onClick={build}>{planned.size ? 'Rebuild' : 'Build plan'}</Button>
          )}
          <div className="relative" data-more onKeyDown={(e) => e.key === 'Escape' && setMore(false)}>
            <Button look="ghost" icon={<Ellipsis size={17} />} aria-label="More" aria-expanded={more} onClick={() => setMore(!more)} />
            <Drop open={more} className="top-full right-0 w-52" inner={{ className: 'grid' }}>
              {([
                [FileText, 'Download plan (PDF)', savePdf, !hasCourses],
                [Link2, 'Copy share link', () => void share(), !planned.size],
                [Trash2, 'Clear plan', () => { p.clearPlan(); setToast('Plan cleared', true); }, !planned.size],
                [RotateCcw, 'Start over', () => { startOwn(); setToast('Everything was cleared', true); }, p.isEmpty],
              ] as const).map(([Icon, label, act, off]) => (
                <Button key={label} look="ghost" className="!justify-start" icon={<Icon size={14} />} disabled={off} onClick={() => { setMore(false); act(); }}>{label}</Button>
              ))}
            </Drop>
          </div>
        </header>

        <Expand open={!!p.shared}>
          {p.shared && <div role="status" className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-6 py-3">
            <p className="flex-1 basis-80 text-[13px]">This link contains a shared plan with {p.shared.plan.reduce((n, s) => n + s.courses.length, 0)} courses. Opening it replaces the plan and programs saved in this browser.</p>
            <Button look="primary" onClick={() => { p.openShared(); countStep('opened-shared-plan'); go('plan'); }}>Open shared plan</Button>
            <Button onClick={p.dismissShared}>Keep mine</Button>
          </div>}
        </Expand>

        <div className="flex min-h-0 flex-1">
          <motion.aside aria-label="Programs and progress" className="hidden shrink-0 overflow-hidden border-r border-line bg-surface lg:block" initial={false} animate={{ width: collapsed ? FOLDED : SIDEBAR }} transition={SPRING}>
            <div className="h-full" style={{ width: collapsed ? FOLDED : SIDEBAR }}>{wide && sidebar(false)}</div>
          </motion.aside>

          <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4">
              <nav aria-label="Views" className="-ml-3 flex">
                {VIEWS.map(([id, label]) => (
                  <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)} className={cn('relative flex h-8 items-center rounded-lg px-3 text-[13px] font-medium transition-colors', view === id ? 'text-ink' : 'text-soft hover:text-ink')}>
                    {view === id && <motion.span layoutId="view" className="absolute inset-0 rounded-lg bg-line/70" transition={SPRING} />}
                    <span className="relative">{label}</span>
                  </button>
                ))}
              </nav>
              {view === 'plan' && planned.size > 0 && (
                <p className="ml-auto flex items-center gap-3 text-[13px] text-soft max-sm:[&:not(:has(button))]:hidden">
                  <span className="max-sm:hidden"><span className="font-mono">{showCredits(creditRange([...taken, ...planned.keys()], byCode))}</span> credits</span>
                  {notes.length > 0 && (
                    <Button look="ghost" className={cn(warnings > 0 && '!text-warn')} icon={warnings > 0 && <TriangleAlert size={14} />} onClick={() => setNoting(true)}>
                      {warnings > 0 ? `${warnings} to check` : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`}
                    </Button>
                  )}
                </p>
              )}
            </div>

            {view === 'plan' && (
              <>
                <Banner p={p} onBuild={build} onExample={tryExample} onStart={() => go('profile', 'programs')} onStartOwn={startOwn} />
                <Board
                  boardRef={boardRef} plan={board} taken={taken} byCode={byCode} warnings={p.warnings} maxCredits={goals.maxCredits}
                  drag={drag} dropped={dropped} onOpen={open} room={p.room} onAdd={find} onAddTaken={() => go('profile', 'taken')} onAddSemester={p.addSemester} onRemoveSemester={p.removeSemester}
                />
              </>
            )}
            {view !== 'plan' && (
              <motion.div ref={center} layoutScroll className="min-h-0 flex-1 overflow-y-auto pt-2">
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
                      <div className="mx-auto mb-8 max-w-2xl px-6 pt-4">
                        <h2 className="text-2xl font-semibold tracking-tight text-balance">Plan your UMass degree</h2>
                        <p className="mt-1.5 max-w-prose text-soft">Tell us what you're studying and get a plan for every semester. <Button look="link" className="!text-[14px]" onClick={tryExample}>Try an example</Button></p>
                      </div>
                    )}
                    <ProfileView
                      programs={programList} choices={p.choices} onChoices={p.setChoices} courses={data.courses} byCode={byCode} taken={taken}
                      onToggleTaken={p.toggleTaken} onAddTaken={p.addTaken} goals={goals} onGoals={p.setGoals} hasPlan={planned.size > 0} onBuild={build} focus={focus}
                    >
                      <SaveWork isEmpty={p.isEmpty} hasCourses={hasCourses} onPdf={savePdf} onSave={p.saveToFile} onRead={p.readFile} onOpen={p.open} />
                    </ProfileView>
                    <p className="mx-auto max-w-2xl px-6 pb-8 text-[12px] text-soft">
                      Student project, not affiliated with UMass Amherst. Courses and requirements come from the{' '}
                      <a href="https://catalog.umass.edu/undergradguide/2026-2027/default.html" target="_blank" rel="noreferrer">{data.edition} Guide to Undergraduate Programs</a>,
                      CICS course pages and the registrar's Gen Ed list, collected {data.built}. Your choices stay on your device. Visits are counted without cookies. Check SPIRE and your advisor before registering.
                    </p>
                  </>
                )}
              </motion.div>
            )}
          </main>
        </div>
      </div>

      <Sheet open={menu && !wide} onClose={() => setMenu(false)} side="left" label="Programs and progress" className="w-80">
        <div className="flex justify-end px-2 pt-2"><CloseButton onClick={() => setMenu(false)} /></div>{sidebar(true)}
      </Sheet>
      <Sheet open={nav.finding} onClose={nav.back} side="center" label="Course search" className="w-full">{finder}</Sheet>
      <Sheet open={noting} onClose={() => setNoting(false)} side="right" label="Plan notes" className="w-full sm:w-96"><PlanNotes notes={notes} onClose={() => setNoting(false)} /></Sheet>
      <Sheet open={!!course} onClose={closeCourse} side="right" label={showing ? `${showing.code} ${showing.title}` : 'Course'} className="w-full sm:w-[540px]">
        {showing && (
          <CourseDrawer
            result={hit?.course.code === showing.code ? hit : undefined}
            course={showing} byCode={byCode} links={p.links} taken={takenSet} plan={board} planned={planned} buckets={p.buckets(showing.code)} hasPrograms={statuses.length > 0}
            reasons={p.reasons.get(showing.code) ?? []} issues={p.warnings.filter((w) => w.code === showing.code).map((w) => w.text)} swaps={p.swapsFor(showing.code)}
            genEdNames={data.genEd} semesters={semesters} canGoBack={trail.length > 1} onBack={nav.back} onClose={closeCourse}
            onOpen={(next) => push({ trail: [...trail, next] })} onMove={move}
            onSwap={(from, to) => { p.swap(from, to); nav.replace({ trail: [...trail.slice(0, -1), to] }); setToast(`Swapped ${from} for ${to}`, true); }}
          />
        )}
      </Sheet>
      <DragOverlay dropAnimation={null}>
        {drag && byCode.has(drag.code) && <CardFace floating course={byCode.get(drag.code)!} issues={[]} />}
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

/** At most one message above the board: the next thing the student should do. */
function Banner({ p, onBuild, onExample, onStart, onStartOwn }: { p: Planner; onBuild: () => void; onExample: () => void; onStart: () => void; onStartOwn: () => void }) {
  const done = p.finished[0];
  const [text, ...actions] =
    done ? [`Did you finish your ${done.courses.length === 1 ? 'course' : `${done.courses.length} courses`} from ${done.name}?`, <Button key="done" onClick={() => p.finishSemester(done)}>Mark as completed</Button>]
    : p.stale ? ['You changed your profile since building this plan.', <Button key="update" onClick={onBuild}>Update my plan</Button>]
    : p.example ? ['This is an example student.', <Button key="own" onClick={onStartOwn}>Start my own plan</Button>]
    : p.planned.size ? []
    : p.choices.length ? ['Your semesters are empty.', <Button key="build" onClick={onBuild}>Build my plan</Button>]
    : ['Pick your majors and minors to get a plan.', <Button key="pick" look="primary" onClick={onStart}>Pick my programs</Button>, <Button key="undecided" onClick={onBuild}>I'm undecided</Button>, p.isEmpty && <Button key="example" look="ghost" onClick={onExample}>Try an example</Button>];
  return (
    <Expand open={!!text} className="px-6 pb-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-surface py-2.5 pr-2.5 pl-4">
        <p className="mr-auto text-[13px] text-body">{text}</p>{actions}
      </div>
    </Expand>
  );
}
