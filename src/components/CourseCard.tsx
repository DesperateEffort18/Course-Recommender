import { useState } from 'react';
import { showCredits } from '../lib/plan';
import { checkPrereqs } from '../lib/prereq';
import type { Result } from '../lib/search';
import type { Course } from '../lib/types';

interface Props {
  course: Course;
  result?: Result;
  programNames?: string[];
  genEdNames: Record<string, string>;
  taken: Set<string>;
  semesters: string[];
  plannedIn?: string;
  onPlan: (code: string, semester: string) => void;
  onTaken: (code: string) => void;
}

function reasons(result: Result | undefined, programNames: string[] | undefined): string {
  if (!result) return '';
  const parts: string[] = [];
  if (result.matched.length) parts.push(`Title mentions ${result.matched.slice(0, 3).join(', ')}`);
  else if (result.related) parts.push(`\u201c${result.related.title}\u201d is close to \u201c${result.related.query}\u201d`);
  if (programNames?.length) parts.push(`listed in the ${programNames.join(' and ')} requirements`);
  const text = parts.join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function Prereqs({ course, taken }: { course: Course; taken: Set<string> }) {
  const status = checkPrereqs(course, taken);
  if (status.kind === 'unknown') return <p className="prereq muted">Prerequisites: not in the guide, check SPIRE</p>;
  const label = { text: 'Prerequisites', met: 'Prerequisites met', missing: 'Prerequisites' }[status.kind];
  return (
    <p className={`prereq ${status.kind}`}>
      <b>{label}:</b> {course.prereq}
      {status.kind === 'missing' && taken.size > 0 && (
        <span className="need"> Still needed: {status.groups.map((g) => g.join(' or ')).join('; ')}.</span>
      )}
    </p>
  );
}

export function CourseCard(props: Props) {
  const { course, result, programNames, genEdNames, taken, semesters, plannedIn, onPlan, onTaken } = props;
  const [open, setOpen] = useState(false);
  const why = reasons(result, programNames);
  const description = course.description?.replace(/\s*Prerequisites?:.*$/, '');
  const long = (description?.length ?? 0) > 220;
  const when = course.offered?.length ? course.offered.at(-1) : course.terms?.join(' & ');

  return (
    <li className="course">
      <div className="course-main">
        <p className="course-code">
          {course.code}
          <span>{showCredits(course.credits)} cr</span>
          {when && <span>{course.offered?.length ? `Listed for ${when}` : `Usually ${when}`}</span>}
        </p>
        <h3>
          <a href={course.url} target="_blank" rel="noreferrer">{course.title}</a>
        </h3>
        {why && <p className="why">{why}</p>}
        {description && (
          <p className="description">
            {open || !long ? description : `${description.slice(0, 200).replace(/\s\S*$/, '')}\u2026`}{' '}
            {long && (
              <button className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
                {open ? 'Show less' : 'Read more'}
              </button>
            )}
          </p>
        )}
        <Prereqs course={course} taken={taken} />
        {course.genEd && (
          <ul className="gen-eds" aria-label="Gen Ed designations">
            {course.genEd.map((g) => <li key={g}><b>{g}</b> {genEdNames[g]}</li>)}
          </ul>
        )}
      </div>
      <div className="course-actions">
        <select
          aria-label={`Plan ${course.code}`}
          className={plannedIn ? 'planned' : ''}
          value={plannedIn ?? ''}
          onChange={(e) => onPlan(course.code, e.target.value)}
        >
          <option value="">{plannedIn ? 'Remove from plan' : 'Add to plan'}</option>
          {semesters.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="quiet" onClick={() => onTaken(course.code)}>I took this</button>
      </div>
    </li>
  );
}
