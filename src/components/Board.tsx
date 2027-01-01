import { useDraggable, useDroppable } from '@dnd-kit/core';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { CircleCheck, Leaf, Layers2, Plus, Sprout, Sun, TriangleAlert, X } from 'lucide-react';
import { memo, type ReactNode, type Ref } from 'react';
import type { Reason } from '../lib/explain';
import { creditRange, FULL_TIME, seasonOf, showCredits, type PlanWarning, type Semester } from '../lib/plan';
import type { Course } from '../lib/types';
import { Badge, Button, cn, Code, SPRING } from './ui';

export const TAKEN = 'taken';
const ICONS: Record<string, typeof Leaf> = { Fall: Leaf, Spring: Sprout };
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface CardProps {
  course: Course;
  reason?: string;
  doubles: string[];
  issues: string[];
}

export function CardFace({ course, reason, doubles, issues, floating }: CardProps & { floating?: boolean }) {
  return (
    <div className={cn(
      'rounded-lg border bg-surface px-3 py-2.5 text-left transition-[border-color,box-shadow]',
      issues.length ? 'border-warn-line' : 'border-line',
      floating ? 'rotate-1 cursor-grabbing shadow-xl' : 'group-hover:border-faint/50 group-hover:shadow-sm',
    )}>
      <p className="flex items-baseline justify-between gap-2">
        <Code>{course.code}</Code>
        <span className="font-mono text-[11px] text-faint">{showCredits(course.credits)} cr</span>
      </p>
      <p className="mt-0.5 text-[13px] leading-snug text-pretty">{course.title}</p>
      {reason && <p className="mt-1 truncate text-[11.5px] text-faint" title={reason}>{reason}</p>}
      {doubles.length > 0 && (
        <p className="mt-1.5"><Badge tone="ok" icon={<Layers2 size={11} />} title={`Counts for ${doubles.join(' and ')}`}>Double-count</Badge></p>
      )}
      {issues.map((text) => (
        <p key={text} className="mt-1.5 flex gap-1.5 text-[11.5px] leading-4 font-medium text-warn"><TriangleAlert size={12} className="mt-0.5 shrink-0" />{sentence(text)}</p>
      ))}
    </div>
  );
}

const PlannedCard = memo(function PlannedCard({ from, still, onOpen, ...card }: CardProps & { from: string; still: boolean; onOpen: (code: string) => void }) {
  const { code } = card.course;
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `plan:${code}`, data: { code, from } });
  return (
    <motion.li
      layout layoutId={code} className="group list-none" initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: isDragging ? 0.35 : 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
      // The dragged card is already where the student put it, so only its neighbours glide.
      transition={still ? { duration: 0 } : SPRING}
    >
      <div
        ref={setNodeRef} {...attributes} {...listeners} aria-label={`${code} ${card.course.title}${card.issues.length ? `. ${card.issues.join('. ')}` : ''}`}
        className="cursor-grab touch-manipulation rounded-lg select-none"
        onClick={() => onOpen(code)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isDragging) { e.preventDefault(); onOpen(code); } else listeners?.onKeyDown?.(e);
        }}
      >
        <CardFace {...card} />
      </div>
    </motion.li>
  );
});

function CreditBar({ credits, limit }: { credits: number; limit: number }) {
  const over = credits > limit;
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Credits" aria-valuenow={credits} aria-valuemax={limit}>
      <motion.div
        className={cn('h-full rounded-full transition-colors', over ? 'bg-amber-500' : credits >= 12 ? 'bg-ok' : 'bg-faint')}
        initial={false} animate={{ width: `${Math.min(100, (100 * credits) / limit)}%` }} transition={{ type: 'spring', stiffness: 200, damping: 28 }}
      />
    </div>
  );
}

function Column({ id, title, icon, aside, bar, footer, dragging, issues, own, slim, children }: {
  /** Narrower, so an empty column doesn't push the plan off a phone screen. */
  slim?: boolean;
  id: string; title: string; icon: ReactNode; aside: ReactNode; bar?: ReactNode; footer?: ReactNode;
  dragging: boolean; own: boolean; issues: PlanWarning[]; children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const active = dragging && !own;
  const bad = issues.length > 0;
  return (
    <section
      ref={setNodeRef} aria-label={title} data-column={id}
      className={cn(
        'relative flex min-h-full shrink-0 snap-start flex-col rounded-xl border p-2 transition-colors', slim ? 'w-40' : 'w-[78vw] max-w-68 sm:w-64',
        !active ? 'border-transparent bg-sunken/60' : bad ? 'border-dashed border-warn-line bg-warn-soft/40' : 'border-dashed border-ok-line bg-ok-soft/40',
        active && isOver && (bad ? 'border-solid !border-warn !bg-warn-soft' : 'border-solid !border-ok !bg-ok-soft'),
      )}
    >
      <header className="px-1.5 pt-1 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-faint">{icon}</span>
          <h3 className="text-[13px] font-semibold">{title}</h3>
          <span className="ml-auto flex items-center font-mono text-[11.5px] text-soft">{aside}</span>
        </div>
        {bar}
      </header>
      <ul className="flex flex-1 flex-col gap-1.5">{children}</ul>
      {footer}
      <AnimatePresence>
        {active && isOver && (
          <motion.div
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
            className={cn('pointer-events-none sticky bottom-2 z-10 mt-2 grid gap-1 rounded-lg border bg-surface p-2.5 text-[12px] leading-4 font-medium shadow-lg', bad ? 'border-warn-line text-warn' : 'border-ok-line text-ok')}
          >
            {bad ? issues.slice(0, 4).map((w) => (
              <p key={`${w.code}${w.text}`} className="flex gap-1.5"><TriangleAlert size={13} className="mt-0.5 shrink-0" />{w.code ? `${w.code} ${w.text}` : `${w.semester} ${w.text}`}</p>
            )) : <p className="flex gap-1.5"><CircleCheck size={13} className="mt-0.5 shrink-0" />No problems here</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

interface BoardProps {
  boardRef: Ref<HTMLDivElement>;
  plan: Semester[];
  taken: string[];
  byCode: Map<string, Course>;
  warnings: PlanWarning[];
  reasons: Map<string, Reason[]>;
  doubles: Map<string, string[]>;
  maxCredits: number;
  /** The course being dragged, where it came from, and what each column would do to it. */
  drag: { code: string; from?: string; previews: Map<string, PlanWarning[]> } | null;
  /** Just dropped, so it shouldn't glide from its old place. */
  dropped: string;
  onOpen: (code: string) => void;
  /** Credits left in each semester for courses of the student's choice. */
  room: Map<string, number>;
  onAdd: (semester: string) => void;
  onAddTaken: () => void;
  onAddSemester: () => void;
  onRemoveSemester: (name: string) => void;
}

export function Board(props: BoardProps) {
  const { boardRef, plan, taken, byCode, warnings, reasons, doubles, maxCredits, drag, dropped, onOpen, room, onAdd, onAddTaken, onAddSemester, onRemoveSemester } = props;
  const card = (code: string, from: string, issues: string[] = []) => {
    const course = byCode.get(code);
    return course && (
      <PlannedCard
        key={code} course={course} from={from} still={dropped === code} issues={issues}
        reason={from === TAKEN ? undefined : reasons.get(code)?.[0]?.text} doubles={doubles.get(code) ?? NONE} onOpen={onOpen}
      />
    );
  };
  const last = plan.at(-1);
  return (
    <motion.div ref={boardRef} layoutScroll className={cn('flex-1 overflow-auto scroll-px-4 overscroll-x-contain', !drag && 'snap-x')}>
      <LayoutGroup>
        <div className="flex min-h-full w-max items-stretch gap-3 px-4 pb-4">
          <Column
            id={TAKEN} title="Completed" slim={!taken.length} icon={<CircleCheck size={14} />} dragging={!!drag} own={drag?.from === TAKEN} issues={drag?.previews.get(TAKEN) ?? NO_WARNINGS}
            aside={`${showCredits(creditRange(taken, byCode))} cr`}
            footer={<Button look="ghost" icon={<Plus size={14} />} className="mt-1.5 w-full !justify-start" aria-label="Add courses you've taken" onClick={onAddTaken}>Add course</Button>}
          >
            <AnimatePresence initial={false} mode="popLayout">{taken.map((c) => card(c, TAKEN))}</AnimatePresence>
            {!taken.length && <li className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[12.5px] text-faint">Nothing yet. Add AP, IB or transfer credit here, and drag courses over as you finish them.</li>}
          </Column>
          {plan.map((s) => {
            const credits = creditRange(s.courses, byCode);
            const Icon = ICONS[seasonOf(s.name)] ?? Sun;
            const own = warnings.filter((w) => w.semester === s.name);
            return (
              <Column
                key={s.name} id={s.name} title={s.name} icon={<Icon size={14} />} dragging={!!drag} own={drag?.from === s.name}
                issues={drag?.previews.get(s.name) ?? NO_WARNINGS}
                aside={<>
                  <span className={cn(credits[0] > maxCredits && 'font-semibold text-warn')}>{showCredits(credits)}</span><span className="text-faint">/{maxCredits}</span>
                  {s === last && !s.courses.length && plan.length > 1 && (
                    <button aria-label={`Remove ${s.name}`} className="ml-1.5 rounded p-0.5 text-faint hover:bg-line hover:text-ink" onClick={() => onRemoveSemester(s.name)}><X size={13} /></button>
                  )}
                </>}
                bar={<>
                  <CreditBar credits={credits[0]} limit={maxCredits} />
                  {own.filter((w) => !w.code).map((w) => <p key={w.text} className="mt-1.5 flex gap-1.5 text-[11.5px] leading-4 font-medium text-warn"><TriangleAlert size={12} className="mt-0.5 shrink-0" />{sentence(w.text.replace(/^is /, ''))}</p>)}
                </>}
                footer={
                  <Button look="ghost" icon={<Plus size={14} />} className="mt-1.5 w-full !justify-start" aria-label={`Add a course to ${s.name}`} onClick={() => onAdd(s.name)}>Add course</Button>
                }
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {s.courses.map((c) => card(c, s.name, own.filter((w) => w.code === c).map((w) => w.text)))}
                </AnimatePresence>
                {room.has(s.name) && !drag && (
                  <li>
                    <button onClick={() => onAdd(s.name)} className="w-full rounded-lg border border-dashed border-faint/50 px-3 py-2.5 text-left text-[12.5px] text-soft transition-colors hover:border-accent-ink hover:text-ink">
                      <span className="block font-medium">Room for {room.get(s.name)} elective credits</span>
                      <span className="text-[11.5px] text-faint">{credits[0] < FULL_TIME ? `Full-time is ${FULL_TIME} or more. ` : ''}Pick something you like</span>
                    </button>
                  </li>
                )}
              </Column>
            );
          })}
          <button onClick={onAddSemester} className="flex w-40 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-[13px] font-medium text-soft transition-colors hover:border-faint hover:text-ink">
            <Plus size={14} /> Add semester
          </button>
        </div>
      </LayoutGroup>
    </motion.div>
  );
}

const NONE: string[] = [];
const NO_WARNINGS: PlanWarning[] = [];
