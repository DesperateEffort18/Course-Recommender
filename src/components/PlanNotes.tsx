import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Planner } from '../lib/usePlanner';
import { Button, CloseButton } from './ui';

interface Note { key: string; title: string; text: ReactNode; warn?: boolean; action?: [string, () => void] }

interface Actions { onCourse: (code: string) => void; onTimeline: () => void; onFind: () => void }

/** Everything worth knowing about the plan as a whole. The board only shows how many there are. */
export function planNotes(p: Planner, unpublished: string[], { onCourse, onTimeline, onFind }: Actions): Note[] {
  const { report, byCode, planned, choices, removed } = p;
  if (!planned.size) return [];
  const name = (c: string) => `${c} ${byCode.get(c)?.title ?? ''}`;
  const notes: (Note | false | undefined)[] = [
    ...p.warnings.map((w): Note => ({
      key: `${w.semester}${w.code}${w.text}`, warn: true, title: w.code ?? w.semester, text: w.code ? `In ${w.semester}. It ${w.text}.` : `This semester ${w.text}.`,
      action: w.code ? ['Open course', () => onCourse(w.code!)] : undefined,
    })),
    !!report?.leftOver.length && {
      key: 'left', title: report.leftOver.length === 1 ? "One course doesn't fit" : `${report.leftOver.length} courses don't fit`,
      text: `There's no room before your last semester for ${report.leftOver.map(name).join('; ')}.`, action: ['Change my timeline', onTimeline],
    },
    !!report?.unfilled.length && { key: 'choose', title: 'Choose these yourself', text: `${report.unfilled.join('; ')}.` },
    unpublished.length > 0 && { key: 'unpublished', title: `No course list for ${unpublished.join(' or ')}`, text: "The guide doesn't publish one, so ask the department what to add." },
    p.freeLeft >= 3 && {
      key: 'free', title: `${p.freeLeft} credits are yours to choose`,
      text: `A degree needs 120. ${choices.length ? 'Use them for electives, a minor or a second major.' : 'This leaves room for a major once you pick one.'}`, action: ['Find electives', onFind],
    },
    removed.length > 0 && {
      key: 'removed', title: `Rebuilding avoids ${removed.length === 1 ? 'a course' : `${removed.length} courses`} you removed`, text: `${removed.join(', ')}.`, action: ['Allow again', p.allowRemoved],
    },
  ];
  return notes.filter((n): n is Note => !!n);
}

export const PlanNotes = ({ notes, onClose }: { notes: Note[]; onClose: () => void }) => (
  <>
    <header className="flex items-center justify-between border-b border-line py-3 pr-3 pl-6"><h2 className="text-sm font-semibold">Plan notes</h2><CloseButton onClick={onClose} /></header>
    <ul className="flex-1 divide-y divide-line overflow-y-auto px-6">
      {notes.map((n) => (
        <li key={n.key} className="grid justify-items-start gap-1 py-4">
          <p className="flex items-center gap-1.5 text-[13.5px] font-medium">{n.warn && <TriangleAlert size={14} className="text-warn" />}{n.title}</p>
          <p className="text-[13px] text-soft">{n.text}</p>
          {n.action && <Button look="link" className="mt-1" onClick={n.action[1]}>{n.action[0]}</Button>}
        </li>
      ))}
      {!notes.length && <li className="py-6 text-soft">Nothing to check.</li>}
    </ul>
  </>
);
