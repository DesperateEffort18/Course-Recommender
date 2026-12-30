import { useState } from 'react';
import { checkPlan, creditRange, showCredits, type Semester } from '../lib/plan';
import type { Course } from '../lib/types';
import { CoursePicker } from './CoursePicker';

interface Props {
  plan: Semester[];
  taken: string[];
  courses: Course[];
  byCode: Map<string, Course>;
  genEdNames: Record<string, string>;
  onPlan: (code: string, semester: string) => void;
  onAddSemester: () => void;
  shareUrl: () => string;
}

export function PlanView({ plan, taken, courses, byCode, genEdNames, onPlan, onAddSemester, shareUrl }: Props) {
  const [copied, setCopied] = useState('');
  const all = new Set([...taken, ...plan.flatMap((s) => s.courses)]);
  const warnings = checkPlan(plan, taken, byCode);
  const covered = new Map<string, string[]>();
  for (const code of all) for (const g of byCode.get(code)?.genEd ?? []) covered.set(g, [...(covered.get(g) ?? []), code]);

  const share = async () => {
    const url = shareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied('Link copied');
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  return (
    <div className="plan">
      <header className="plan-head">
        <div>
          <h2>Your semesters</h2>
          <p>{showCredits(creditRange([...all], byCode))} credits, counting courses you've taken. Saved in this browser.</p>
        </div>
        <div className="plan-buttons">
          <button className="quiet" onClick={onAddSemester}>Add a semester</button>
          <button className="primary" onClick={share}>Copy share link</button>
          <span role="status">{copied}</span>
        </div>
      </header>
      <div className="semesters">
        {plan.map((s) => (
          <section key={s.name} aria-label={s.name}>
            <h3>{s.name}<span>{showCredits(creditRange(s.courses, byCode))} cr</span></h3>
            <ul>
              {s.courses.map((code) => {
                const issues = warnings.filter((w) => w.semester === s.name && w.code === code);
                return (
                  <li key={code} className={issues.length ? 'issue' : ''}>
                    <div>
                      <b>{code}</b> {byCode.get(code)?.title}
                      {issues.map((w) => <em key={w.text}>{w.text.charAt(0).toUpperCase() + w.text.slice(1)}</em>)}
                    </div>
                    <button className="x" aria-label={`Remove ${code} from ${s.name}`} onClick={() => onPlan(code, '')}>×</button>
                  </li>
                );
              })}
            </ul>
            {warnings.filter((w) => w.semester === s.name && !w.code).map((w) => <p key={w.text} className="over">{s.name} {w.text}</p>)}
            <CoursePicker label={`Add to ${s.name}`} placeholder="Code or title" courses={courses} exclude={all} onPick={(c) => onPlan(c, s.name)} />
          </section>
        ))}
      </div>
      <section className="coverage">
        <h3>Gen Eds in your plan</h3>
        <ul>
          {Object.entries(genEdNames).map(([g, name]) => (
            <li key={g} className={covered.has(g) ? 'on' : ''}>
              <b>{g}</b> {name}
              <span>{covered.get(g)?.join(', ') ?? 'None yet'}</span>
            </li>
          ))}
        </ul>
        <p className="muted">This shows what your courses are designated for, not whether you've met every rule. Confirm with your advisor.</p>
      </section>
    </div>
  );
}
