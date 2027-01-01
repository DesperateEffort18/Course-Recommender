import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { bySemester, currentSemester, nextSemesters, semestersBetween } from '../lib/plan';
import type { Choice, Course, Goals, Program } from '../lib/types';
import { CoursePicker } from './CoursePicker';
import { ProgramPicker } from './ProgramPicker';
import { TranscriptImport } from './TranscriptImport';
import { Button, cn, Code } from './ui';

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
  /** Shown after the build button. */
  children?: ReactNode;
}

export function ProfileView(props: Props) {
  const { programs, choices, onChoices, courses, byCode, taken, onToggleTaken, onAddTaken, goals, onGoals, hasPlan, onBuild } = props;
  const [own, setOwn] = useState('');
  const starts = [...new Set([currentSemester(new Date()), ...nextSemesters(new Date(), 3), goals.start])].sort(bySemester);
  const finishes = semestersBetween(goals.start, `Spring ${Number(goals.start.split(' ')[1]) + 6}`);

  const setInterest = (name: string) =>
    onGoals({ ...goals, interests: goals.interests.includes(name) ? goals.interests.filter((i) => i !== name) : [...goals.interests, name] });
  const addOwn = () => {
    const names = own.split(',').map((s) => s.trim()).filter((s) => s && !goals.interests.includes(s));
    if (names.length) onGoals({ ...goals, interests: [...goals.interests, ...names] });
    setOwn('');
  };

  return (
    <div className="profile mx-auto w-full max-w-3xl px-4 pb-10">
      <Part id="programs" title="What you're studying" hint="Undecided? Leave this blank. You'll get a plan of Gen Eds and courses you might like, and you can add a major later.">
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <ProgramPicker
            label="Majors" placeholder="Search or scroll, such as business" choices={choices} onChange={onChoices}
            programs={programs.filter((p) => p.kind !== 'Minor')}
          />
          <ProgramPicker
            label="Minors" placeholder="Search or scroll" choices={choices} onChange={onChoices}
            programs={programs.filter((p) => p.kind === 'Minor')}
          />
        </div>
      </Part>

      <Part id="taken" title="Courses you've taken" hint="Just starting? Skip this, or add the UMass courses your AP, IB or transfer credit counts as.">
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <CoursePicker label="Add a course" placeholder="Code or title, such as MATH 131" courses={courses} exclude={new Set(taken)} onPick={onToggleTaken} />
          <TranscriptImport byCode={byCode} taken={taken} hasPlan={hasPlan} onAdd={onAddTaken} />
        </div>
        {taken.length > 0 && (
          <ul className="chips mt-4 flex flex-wrap gap-1.5" aria-label="Courses taken">
            {taken.map((c) => (
              <li key={c}>
                <button onClick={() => onToggleTaken(c)} aria-label={`Remove ${c}`} title={byCode.get(c)?.title} className="inline-flex items-center gap-1 rounded-md border border-ok-line bg-ok-soft px-2 py-1 text-ok hover:border-ok">
                  <Code className="!text-[11.5px]">{c}</Code><X size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part id="interests" title="What you like" hint="Your plan uses these to choose electives and Gen Eds.">
        <div className="flex flex-wrap gap-1.5">
          {[...IDEAS, ...goals.interests.filter((i) => !IDEAS.includes(i))].map((name) => {
            const on = goals.interests.includes(name);
            return <button key={name} aria-pressed={on} onClick={() => setInterest(name)} className={cn('rounded-full border px-3 py-1 text-[13px] transition-colors', on ? 'border-accent bg-accent text-white' : 'border-line bg-surface text-soft hover:border-faint hover:text-ink')}>{name}</button>;
          })}
        </div>
        <form className="mt-4 flex max-w-md items-center gap-2" onSubmit={(e) => { e.preventDefault(); addOwn(); }}>
          <input id="own" aria-label="Another interest" className="field" value={own} placeholder="Something else, such as disease outbreaks" onChange={(e) => setOwn(e.target.value)} />
          <Button type="submit" className="!h-9" disabled={!own.trim()}>Add</Button>
        </form>
      </Part>

      <Part id="timeline" title="Your timeline">
        <div className="grid gap-4 text-[13px] font-medium sm:grid-cols-3">
          <label>First semester to plan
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
          <label>Most credits per semester
            <select className="field mt-1.5 font-normal" value={goals.maxCredits} onChange={(e) => onGoals({ ...goals, maxCredits: Number(e.target.value) })}>
              {[12, 13, 14, 15, 16, 17, 18, 19, 20].map((n) => <option key={n} value={n}>{n}{n === 12 ? ' (full-time minimum)' : n === 15 ? ' (about 4 years)' : ''}</option>)}
            </select>
          </label>
        </div>
      </Part>

      <div className={cn('mt-6 flex flex-wrap items-center gap-x-4 gap-y-2', !hasPlan && 'sticky bottom-0 z-20 -mx-4 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur')}>
        <Button look="primary" className="!h-10 !px-5 !text-sm" onClick={onBuild}>{hasPlan ? 'Rebuild my plan' : 'Build my plan'}</Button>
        <p className="text-[13px] text-soft">
          {hasPlan ? 'Courses you added or moved yourself stay where they are.'
            : `${choices.length ? '' : 'No major picked, so this starts with Gen Eds. '}You can change every course afterwards.`}
        </p>
      </div>
      <div className="mt-8"><Part id="saved" title="Your saved work">{props.children}</Part></div>
    </div>
  );
}

const Part = ({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) => (
  <section id={`profile-${id}`} className="scroll-mt-4 border-b border-line py-6 first:pt-0">
    <h2 className="mb-3 text-[15px] font-semibold tracking-tight">{title}</h2>
    {hint && <p className="-mt-2 mb-3 text-soft">{hint}</p>}
    {children}
  </section>
);
