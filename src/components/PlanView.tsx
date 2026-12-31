import { useState } from 'react';
import { programName, type Reason } from '../lib/explain';
import { checkPlan, creditRange, showCredits, type Semester } from '../lib/plan';
import { progress, type ProgramStatus, type Row } from '../lib/requirements';
import type { Course } from '../lib/types';
import { CoursePicker } from './CoursePicker';
import { Progress } from './Progress';

interface Props {
  plan: Semester[];
  taken: string[];
  courses: Course[];
  byCode: Map<string, Course>;
  statuses: ProgramStatus[];
  genEd: Row[];
  reasons: Map<string, Reason[]>;
  /** What the last build couldn't do. */
  report: { leftOver: string[]; unfilled: string[] } | null;
  removed: number;
  canBuild: boolean;
  onBuild: () => void;
  onProfile: () => void;
  onAllowRemoved: () => void;
  onPlan: (code: string, semester: string) => void;
  onTaken: (code: string) => void;
  onSwap: (from: string, to: string) => void;
  options: (row: Row, code: string) => Course[];
  onAddSemester: () => void;
  onClear: () => void;
  shareUrl: () => string;
  /** Downloads everything as a file and returns its name. */
  onSave: () => string;
}

function PlannedCourse({ code, semester, issues, ...p }: { code: string; semester: string; issues: string[] } & Pick<Props, 'plan' | 'byCode' | 'reasons' | 'onPlan' | 'onTaken' | 'onSwap' | 'options'>) {
  const [open, setOpen] = useState(false);
  const course = p.byCode.get(code);
  const reasons = p.reasons.get(code) ?? [];
  const row = reasons.find((r) => r.row)?.row;
  const swaps = open && row ? p.options(row, code).slice(0, 5) : [];
  return (
    <li className={issues.length ? 'issue' : ''}>
      <div className="planned-course">
        <p><b>{code}</b> <span className="muted">{course && `${showCredits(course.credits)} cr`}</span></p>
        <p><a href={course?.url} target="_blank" rel="noreferrer">{course?.title}</a></p>
        {reasons.map((r) => <p key={r.text} className="reason">{r.text}</p>)}
        {issues.map((t) => <em key={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</em>)}
      </div>
      <button className="link change" aria-expanded={open} aria-label={`Change ${code}`} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button>
      {open && (
        <div className="change-panel">
          {swaps.length > 0 && (
            <>
              <p>Swap for</p>
              <ul>{swaps.map((c) => <li key={c.code}><button onClick={() => p.onSwap(code, c.code)}><b>{c.code}</b> {c.title}</button></li>)}</ul>
            </>
          )}
          <label>Move to
            <select value={semester} onChange={(e) => p.onPlan(code, e.target.value)}>
              {p.plan.map((s) => <option key={s.name}>{s.name}</option>)}
            </select>
          </label>
          <div>
            <button className="quiet" onClick={() => p.onTaken(code)}>I took this</button>
            <button className="quiet" onClick={() => p.onPlan(code, '')}>Remove</button>
          </div>
        </div>
      )}
    </li>
  );
}

export function PlanView(props: Props) {
  const { plan, taken, courses, byCode, statuses, genEd, report, removed, canBuild, onBuild, onProfile, onAllowRemoved, onPlan, onAddSemester, onClear, shareUrl, onSave } = props;
  const [copied, setCopied] = useState('');
  const codes = plan.flatMap((s) => s.courses);
  const all = new Set([...taken, ...codes]);
  const warnings = checkPlan(plan, taken, byCode);
  const isTaken = (c: string) => taken.includes(c);
  const total = creditRange([...all], byCode);
  const unpublished = statuses.filter((s) => !s.rows.length).map((s) => programName(s.program));
  const isMajor = statuses.some((s) => s.program.kind === 'Major');

  const share = async () => {
    const url = shareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied('Link copied');
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  if (!codes.length)
    return (
      <div className="empty">
        <h2>No plan yet</h2>
        <p>
          {canBuild
            ? 'Build one from your majors, minors and interests, then change anything you like.'
            : 'Pick your majors and minors, and a semester-by-semester plan can be built for you.'}
        </p>
        {canBuild
          ? <p className="row"><button className="primary" onClick={onBuild}>Build my plan</button><button className="quiet" onClick={onProfile}>Edit my profile</button></p>
          : <button className="primary" onClick={onProfile}>Go to my profile</button>}
      </div>
    );

  return (
    <div className="plan">
      <header className="plan-head">
        <div>
          <h2>Your semesters</h2>
          <p>
            {showCredits(total)} credits with courses you've taken.
            {isMajor && total[0] < 120 && ` That leaves about ${Math.round(120 - total[0])} of 120 for free electives.`}
          </p>
        </div>
        <div className="plan-buttons">
          {canBuild && <button className="primary" onClick={onBuild}>Rebuild plan</button>}
          <button className="quiet" onClick={() => setCopied(`Saved as ${onSave()}`)}>Save to a file</button>
          <button className="quiet" onClick={share}>Copy share link</button>
          <button className="quiet" onClick={onAddSemester}>Add a semester</button>
          <button className="quiet" onClick={onClear}>Clear plan</button>
          <span role="status">{copied}</span>
        </div>
      </header>
      <p className="draft">This is a draft to bring to your advisor, not a degree audit. Prerequisites are only checked where the guide lists them.</p>

      {report && report.leftOver.length > 0 && (
        <div className="notice">
          <p>
            <b>{report.leftOver.length === 1 ? "One course doesn't" : `${report.leftOver.length} courses don't`} fit before your last semester:</b>{' '}
            {report.leftOver.map((c) => `${c} ${byCode.get(c)?.title ?? ''}`).join('; ')}.
          </p>
          <p>Add a semester or raise your credit limit in <button className="link" onClick={onProfile}>your profile</button>, then rebuild.</p>
        </div>
      )}
      {report && report.unfilled.length > 0 && <div className="notice"><p><b>Choose these yourself:</b> {report.unfilled.join('; ')}.</p></div>}
      {unpublished.length > 0 && (
        <div className="notice">
          <p><b>Not in this plan:</b> courses for {unpublished.join(' and ')}. The guide doesn't list them, so ask the department what to add.</p>
        </div>
      )}
      {removed > 0 && (
        <p className="muted">
          Rebuilding avoids the {removed === 1 ? 'course' : `${removed} courses`} you removed. <button className="link" onClick={onAllowRemoved}>Allow {removed === 1 ? 'it' : 'them'} again</button>
        </p>
      )}

      <div className="semesters">
        {plan.map((s) => (
          <section key={s.name} aria-label={s.name}>
            <h3>{s.name}<span>{showCredits(creditRange(s.courses, byCode))} cr</span></h3>
            <ul>
              {s.courses.map((code) => (
                <PlannedCourse
                  key={code} code={code} semester={s.name} {...props}
                  issues={warnings.filter((w) => w.semester === s.name && w.code === code).map((w) => w.text)}
                />
              ))}
            </ul>
            {warnings.filter((w) => w.semester === s.name && !w.code).map((w) => <p key={w.text} className="over">{s.name} {w.text}</p>)}
            <CoursePicker label={`Add to ${s.name}`} placeholder="Code or title" courses={courses} exclude={all} onPick={(c) => onPlan(c, s.name)} />
          </section>
        ))}
      </div>

      {statuses.length > 0 && (
        <section className="coverage">
          <h3>What this plan covers</h3>
          <ul>
            {statuses.map((s) => {
              const [filled, need] = progress(s.rows);
              return need > 0 && <li key={s.program.id}><b>{programName(s.program)}</b><Progress taken={progress(s.rows, isTaken)[0]} filled={filled} need={need} /></li>;
            })}
            {isMajor && (
              <li><b>General Education</b><Progress taken={progress(genEd, isTaken)[0]} filled={progress(genEd)[0]} need={genEd.length} /></li>
            )}
          </ul>
        </section>
      )}
    </div>
  );
}
