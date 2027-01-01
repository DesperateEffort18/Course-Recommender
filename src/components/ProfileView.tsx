import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { bySemester, currentSemester, nextSemesters, semestersBetween } from '../lib/plan';
import type { Choice, Course, Goals, Program } from '../lib/types';
import { CoursePicker } from './CoursePicker';
import { ProgramPicker } from './ProgramPicker';
import { TranscriptImport } from './TranscriptImport';
import { Button, Chevron, cn, Code, Expand, GLIDE, reveal } from './ui';

const IDEAS = [
  'Artificial intelligence', 'Business and startups', 'Climate and environment', 'Creative writing', 'Data analysis', 'Design',
  'Film and media', 'Finance', 'Global politics', 'Health and medicine', 'History', 'Languages and culture', 'Law and justice',
  'Mental health', 'Music', 'Psychology', 'Social justice', 'Sports', 'Teaching', 'Video games',
];

interface Props {
  programs: Program[];
  choices: Choice[];
  onChoices: (choices: Choice[]) => void;
  courses: Course[];
  byCode: Map<string, Course>;
  taken: string[];
  onToggleTaken: (code: string) => void;
  onAddTaken: (codes: string[]) => void;
  goals: Goals;
  onGoals: (goals: Goals) => void;
  hasPlan: boolean;
  onBuild: () => void;
  /** The part to open when the student came here for it. */
  focus: string;
  /** Saving and sharing, in the last part. */
  children?: ReactNode;
}

/** One part of the profile. Closed, it's a single line that says what's in it. */
function Part({ id, title, summary, open, onToggle, children }: { id: string; title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <motion.section {...GLIDE} id={`profile-${id}`} className="scroll-mt-4">
      <h3>
        <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-4 rounded-xl px-6 py-5 text-left">
          <span className="shrink-0 text-sm font-semibold text-ink">{title}</span>
          <span className={cn('ml-auto truncate text-[13px] text-soft transition-opacity duration-200', open && 'opacity-0')} aria-hidden={open || undefined}>{summary}</span>
          <Chevron open={open} />
        </button>
      </h3>
      <Expand open={open} className="px-6 pb-6">{children}</Expand>
    </motion.section>
  );
}

export function ProfileView(props: Props) {
  const { programs, choices, onChoices, courses, byCode, taken, onToggleTaken, onAddTaken, goals, onGoals, hasPlan, onBuild, focus } = props;
  const [own, setOwn] = useState('');
  const [opened, setOpened] = useState<Set<string>>(new Set([focus || 'programs']));
  useEffect(() => {
    if (!focus) return;
    setOpened((old) => new Set([...old, focus]));
    return reveal(`profile-${focus}`);
  }, [focus]);
  const part = (id: string) => ({
    id, open: opened.has(id),
    onToggle: () => setOpened((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; }),
  });
  const starts = [...new Set([currentSemester(new Date()), ...nextSemesters(new Date(), 3), goals.start])].sort(bySemester);
  const finishes = semestersBetween(goals.start, `Spring ${Number(goals.start.split(' ')[1]) + 6}`);

  const setInterest = (name: string) =>
    onGoals({ ...goals, interests: goals.interests.includes(name) ? goals.interests.filter((i) => i !== name) : [...goals.interests, name] });
  const addOwn = () => {
    const names = own.split(',').map((s) => s.trim()).filter((s) => s && !goals.interests.includes(s));
    if (names.length) onGoals({ ...goals, interests: [...goals.interests, ...names] });
    setOwn('');
  };
  const names = choices.flatMap((c) => programs.find((p) => p.id === c.id)?.name ?? []);

  return (
    <div className="profile mx-auto w-full max-w-2xl px-6 pb-8">
      <motion.div {...GLIDE} className="divide-y divide-line rounded-xl border border-line bg-surface">
        <Part {...part('programs')} title="Majors and minors" summary={names.join(', ') || 'Undecided'}>
          <div className="grid items-start gap-6 sm:grid-cols-2">
            <ProgramPicker label="Majors" placeholder="Search or scroll" choices={choices} onChange={onChoices} programs={programs.filter((p) => p.kind !== 'Minor')} />
            <ProgramPicker label="Minors" placeholder="Search or scroll" choices={choices} onChange={onChoices} programs={programs.filter((p) => p.kind === 'Minor')} />
          </div>
          <Expand open={!choices.length} className="pt-4 text-[13px] text-soft">Undecided? Leave this blank to start with Gen Eds.</Expand>
        </Part>

        <Part {...part('taken')} title="Courses taken" summary={taken.length ? `${taken.length} ${taken.length === 1 ? 'course' : 'courses'}` : 'None yet'}>
          <div className="grid items-start gap-6 sm:grid-cols-2">
            <CoursePicker label="Add a course" placeholder="Code or title" courses={courses} exclude={new Set(taken)} onPick={onToggleTaken} />
            <TranscriptImport byCode={byCode} taken={taken} hasPlan={hasPlan} onAdd={onAddTaken} />
          </div>
          <Expand open={taken.length > 0}>
            <ul className="chips mt-5 flex flex-wrap gap-2" aria-label="Courses taken">
              {taken.map((c) => (
                <motion.li key={c} {...GLIDE} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
                  <button onClick={() => onToggleTaken(c)} aria-label={`Remove ${c}`} title={byCode.get(c)?.title} className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-3 py-1 text-body hover:text-ink">
                    <Code className="!text-[12px]">{c}</Code><X size={12} />
                  </button>
                </motion.li>
              ))}
            </ul>
          </Expand>
          <Expand open={!taken.length} className="pt-4 text-[13px] text-soft">For AP, IB or transfer credit, add the UMass courses it counts as.</Expand>
        </Part>

        <Part {...part('interests')} title="Interests" summary={goals.interests.join(', ') || 'None yet'}>
          <p className="mb-4 text-[13px] text-soft">Used to choose your electives and Gen Eds.</p>
          <div className="flex flex-wrap gap-2">
            {[...IDEAS, ...goals.interests.filter((i) => !IDEAS.includes(i))].map((name) => {
              const on = goals.interests.includes(name);
              return <button key={name} aria-pressed={on} onClick={() => setInterest(name)} className={cn('rounded-full px-3 py-1 text-[13px] transition-colors', on ? 'bg-ink text-canvas' : 'bg-sunken text-body hover:text-ink')}>{name}</button>;
            })}
          </div>
          <form className="mt-5 flex max-w-sm items-center gap-2" onSubmit={(e) => { e.preventDefault(); addOwn(); }}>
            <input id="own" aria-label="Another interest" className="field" value={own} placeholder="Something else" onChange={(e) => setOwn(e.target.value)} />
            <Button type="submit" className="!h-9" disabled={!own.trim()}>Add</Button>
          </form>
        </Part>

        <Part {...part('timeline')} title="Timeline" summary={`${goals.start} to ${goals.finish}`}>
          <div className="grid gap-6 text-[13px] font-medium sm:grid-cols-3">
            <label>First semester
              <select className="field mt-1.5 font-normal" value={goals.start} onChange={(e) => {
                const start = e.target.value;
                const last = semestersBetween(start, goals.finish).length ? goals.finish : start;
                onGoals({ ...goals, start, finish: last });
              }}>
                {starts.map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label>Last semester
              <select className="field mt-1.5 font-normal" value={goals.finish} onChange={(e) => onGoals({ ...goals, finish: e.target.value })}>
                {finishes.map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label>Most credits each
              <select className="field mt-1.5 font-normal" value={goals.maxCredits} onChange={(e) => onGoals({ ...goals, maxCredits: Number(e.target.value) })}>
                {[12, 13, 14, 15, 16, 17, 18, 19, 20].map((n) => <option key={n} value={n}>{n}{n === 12 ? ' (full-time minimum)' : n === 15 ? ' (about 4 years)' : ''}</option>)}
              </select>
            </label>
          </div>
        </Part>

        <Part {...part('saved')} title="Save and print" summary="PDF or backup file">{props.children}</Part>
      </motion.div>

      <div className="sticky bottom-0 mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 bg-canvas py-4">
        <Button look="primary" className="!h-10 !px-5 !text-sm" onClick={onBuild}>{hasPlan ? 'Rebuild my plan' : 'Build my plan'}</Button>
        <p className="text-[13px] text-soft max-sm:hidden">{hasPlan ? 'Courses you added or moved stay where they are.' : 'You can change everything afterwards.'}</p>
      </div>
    </div>
  );
}
