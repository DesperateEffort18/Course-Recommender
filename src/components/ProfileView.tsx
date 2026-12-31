import { useState } from 'react';
import { findCodes, nextSemesters, semestersBetween } from '../lib/plan';
import type { Choice, Course, Program } from '../lib/types';
import { CoursePicker } from './CoursePicker';
import { ProgramPicker } from './ProgramPicker';

export interface Goals {
  interests: string[];
  start: string;
  finish: string;
  maxCredits: number;
}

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
}

export function ProfileView(props: Props) {
  const { programs, choices, onChoices, courses, byCode, taken, onToggleTaken, onAddTaken, goals, onGoals, hasPlan, onBuild } = props;
  const [pasted, setPasted] = useState('');
  const [found, setFound] = useState('');
  const [own, setOwn] = useState('');
  const starts = [...new Set([...nextSemesters(new Date(), 3), goals.start])];
  const finishes = semestersBetween(goals.start, `Spring ${Number(goals.start.split(' ')[1]) + 6}`);

  const setInterest = (name: string) =>
    onGoals({ ...goals, interests: goals.interests.includes(name) ? goals.interests.filter((i) => i !== name) : [...goals.interests, name] });
  const addOwn = () => {
    const names = own.split(',').map((s) => s.trim()).filter((s) => s && !goals.interests.includes(s));
    if (names.length) onGoals({ ...goals, interests: [...goals.interests, ...names] });
    setOwn('');
  };

  return (
    <div className="profile">
      <section>
        <h2>What you're studying</h2>
        <div className="pair">
          <ProgramPicker
            label="Majors" placeholder="Search or scroll, such as business" choices={choices} onChange={onChoices}
            programs={programs.filter((p) => p.kind !== 'Minor')}
          />
          <ProgramPicker
            label="Minors" placeholder="Search or scroll" choices={choices} onChange={onChoices}
            programs={programs.filter((p) => p.kind === 'Minor')}
          />
        </div>
      </section>

      <section>
        <h2>Courses you've taken</h2>
        <div className="pair">
          <CoursePicker label="Add a course" placeholder="Code or title, such as MATH 131" courses={courses} exclude={new Set(taken)} onPick={onToggleTaken} />
          <div>
            <label htmlFor="paste">Or paste a list from SPIRE</label>
            <textarea id="paste" rows={2} value={pasted} placeholder="ECON 103, CICS 110, ENGLWRIT 112" onChange={(e) => setPasted(e.target.value)} />
            <button
              className="quiet" disabled={!pasted.trim()}
              onClick={() => {
                const codes = findCodes(pasted, byCode);
                onAddTaken(codes);
                setFound(codes.length ? `Added ${codes.join(', ')}` : 'No course codes found. They look like ECON 103.');
                if (codes.length) setPasted('');
              }}
            >
              Add these courses
            </button>
            <p className="hint" role="status">{found}</p>
          </div>
        </div>
        {taken.length > 0 && (
          <ul className="chips" aria-label="Courses taken">
            {taken.map((c) => <li key={c}><button onClick={() => onToggleTaken(c)} aria-label={`Remove ${c}`} title={byCode.get(c)?.title}>{c} ×</button></li>)}
          </ul>
        )}
      </section>

      <section>
        <h2>What you like</h2>
        <p className="hint">Your plan uses these to choose electives and Gen Eds.</p>
        <div className="toggles">
          {[...IDEAS, ...goals.interests.filter((i) => !IDEAS.includes(i))].map((name) => (
            <button key={name} aria-pressed={goals.interests.includes(name)} onClick={() => setInterest(name)}>{name}</button>
          ))}
        </div>
        <form className="own" onSubmit={(e) => { e.preventDefault(); addOwn(); }}>
          <label htmlFor="own">Something else</label>
          <input id="own" value={own} placeholder="Disease outbreaks" onChange={(e) => setOwn(e.target.value)} />
          <button className="quiet" disabled={!own.trim()}>Add</button>
        </form>
      </section>

      <section>
        <h2>Your timeline</h2>
        <div className="timeline">
          <label className="field">First semester to plan
            <select value={goals.start} onChange={(e) => {
              const start = e.target.value;
              const last = semestersBetween(start, goals.finish).length ? goals.finish : start;
              onGoals({ ...goals, start, finish: last });
            }}>
              {starts.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="field">Last semester
            <select value={goals.finish} onChange={(e) => onGoals({ ...goals, finish: e.target.value })}>
              {finishes.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="field">Most credits per semester
            <select value={goals.maxCredits} onChange={(e) => onGoals({ ...goals, maxCredits: Number(e.target.value) })}>
              {[12, 13, 14, 15, 16, 17, 18, 19, 20].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        </div>
      </section>

      <div className="build">
        <button className="primary large" disabled={!choices.length} onClick={onBuild}>{hasPlan ? 'Rebuild my plan' : 'Build my plan'}</button>
        <p>
          {!choices.length ? 'Pick at least one major or minor first.'
            : hasPlan ? 'Courses you added or moved yourself stay where they are.'
            : `Covers ${semestersBetween(goals.start, goals.finish).length} semesters. You can change every course afterwards.`}
        </p>
      </div>
    </div>
  );
}
