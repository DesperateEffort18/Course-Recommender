import { useDraggable, useDroppable } from '@dnd-kit/core';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { CircleCheck, Plus, TriangleAlert, X } from 'lucide-react';
import { memo, type ReactNode, type Ref } from 'react';
import { creditRange, showCredits, type PlanWarning, type Semester } from '../lib/plan';
import type { Course } from '../lib/types';
import { Badge, Button, cn, Code, EASE, GLIDE, SPRING } from './ui';

export const TAKEN = 'taken';

interface CardProps {
  course: Course;
  /** Problems with where it is. The card only marks that there are some, and the drawer explains them. */
  issues: string[];
}

/** Code, title and credits. Everything else about a course is in its drawer. */
export function CardFace({ course, issues, floating }: CardProps & { floating?: boolean }) {
  return (
    <div className={cn(
      'rounded-xl border bg-surface p-4 text-left transition-[border-color,box-shadow]',
      issues.length ? 'border-warn-line' : 'border-line',
      floating ? 'cursor-grabbing shadow-xl' : 'group-hover:border-edge group-hover:shadow-sm',
    )}>
      <p className="flex items-center gap-2">
        <Code className="text-[13px] font-bold text-ink">{course.code}</Code>
        {issues.length > 0 && <span title={issues.join('. ')} className="text-warn"><TriangleAlert size={14} /></span>}
        <span className="ml-auto flex"><Badge><span className="font-mono font-normal">{showCredits(course.credits)} cr</span></Badge></span>
      </p>
      <p className="mt-1 truncate text-[13px] text-soft" title={course.title}>{course.title}</p>
    </div>
  );
}

const PlannedCard = memo(function PlannedCard({ from, still, onOpen, ...card }: CardProps & { from: string; still: boolean; onOpen: (code: string) => void }) {
  const { code } = card.course;
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `plan:${code}`, data: { code, from } });
  return (
    <motion.li
      layout layoutId={code} className="group list-none" initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: isDragging ? 0.35 : 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
      // The dragged card is already where the student put it, so only its neighbours glide.
      transition={still ? { duration: 0 } : EASE}
    >
      <div
        ref={setNodeRef} {...attributes} {...listeners} aria-label={`${code} ${card.course.title}${card.issues.length ? `. ${card.issues.join('. ')}` : ''}`}
        className="cursor-grab touch-manipulation rounded-xl select-none"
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

function Column({ id, title, aside, credits, limit, dragging, issues, own, slim, children, footer }: {
  id: string; title: string; aside: ReactNode; footer?: ReactNode; children: ReactNode;
  credits: number;
  /** Missing for completed courses, which have no limit. */
  limit?: number;
  dragging: boolean; own: boolean; issues: PlanWarning[];
  /** Narrower, so an empty column doesn't push the plan off a phone screen. */
  slim?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const active = dragging && !own;
  const bad = issues.length > 0;
  return (
    <motion.section
      {...GLIDE} ref={setNodeRef} aria-label={title} data-column={id}
      className={cn(
        'relative flex min-h-full shrink-0 snap-start flex-col rounded-lg outline-offset-8 transition-[outline-color]', slim ? 'w-36' : 'w-[74vw] max-w-64 sm:w-64',
        active && (isOver ? 'outline-2' : 'outline-1 outline-dashed'), active && (bad ? 'outline-warn-line' : isOver ? 'outline-edge' : 'outline-line'),
      )}
    >
      {/* Every header has the same two rows, so cards start at the same height in each column. */}
      <header className="pb-4">
        <div className="flex h-6 items-center gap-2">
          <h3 className="text-sm font-semibold whitespace-nowrap text-ink">{title}</h3>
          <span className="ml-auto flex items-center font-mono text-[12px] whitespace-nowrap text-soft">{aside}</span>
        </div>
        <div className={cn('mt-2 h-1 overflow-hidden rounded-full', !!limit && 'bg-line')} {...(limit && { role: 'progressbar', 'aria-label': `${title} credits`, 'aria-valuenow': credits, 'aria-valuemax': limit })}>
          {limit && <motion.div className={cn('h-full rounded-full', credits > limit ? 'bg-amber-500' : 'bg-bar')} initial={false} animate={{ width: `${Math.min(100, (100 * credits) / limit)}%` }} transition={SPRING} />}
        </div>
      </header>
      <motion.ul {...GLIDE} className="flex flex-col gap-3">{children}</motion.ul>
      <motion.div {...GLIDE}>{footer}</motion.div>
      <AnimatePresence>
        {active && isOver && (
          <motion.div
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
            className={cn('pointer-events-none sticky bottom-2 z-10 mt-3 grid gap-1 rounded-lg border bg-surface p-3 text-[12px] leading-4 font-medium shadow-lg', bad ? 'border-warn-line text-warn' : 'border-line text-body')}
          >
            {bad ? issues.slice(0, 4).map((w) => (
              <p key={`${w.code}${w.text}`} className="flex gap-1.5"><TriangleAlert size={13} className="mt-0.5 shrink-0" />{w.code ? `${w.code} ${w.text}` : `${w.semester} ${w.text}`}</p>
            )) : <p className="flex gap-1.5"><CircleCheck size={13} className="mt-0.5 shrink-0" />No problems here</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

interface BoardProps {
  boardRef: Ref<HTMLDivElement>;
  plan: Semester[];
  taken: string[];
  byCode: Map<string, Course>;
  warnings: PlanWarning[];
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
  const { boardRef, plan, taken, byCode, warnings, maxCredits, drag, dropped, onOpen, room, onAdd, onAddTaken, onAddSemester, onRemoveSemester } = props;
  const card = (code: string, from: string) => {
    const course = byCode.get(code);
    return course && (
      <PlannedCard key={code} course={course} from={from} still={dropped === code} onOpen={onOpen} issues={from === TAKEN ? [] : warnings.filter((w) => w.code === code).map((w) => w.text)} />
    );
  };
  const add = (label: string, act: () => void, open?: number) => (
    <Button look="ghost" icon={<Plus size={14} />} className="mt-3 w-full !justify-start !px-2" aria-label={label} onClick={act}>
      Add course{open && <span className="ml-auto font-normal text-soft">{open} cr open</span>}
    </Button>
  );
  const last = plan.at(-1);
  return (
    <motion.div ref={boardRef} layoutScroll className={cn('flex-1 overflow-auto scroll-px-6 overscroll-x-contain', !drag && 'snap-x')}>
      <LayoutGroup>
        <div className="flex min-h-full w-max items-stretch gap-6 px-6 pt-3 pb-8">
          <Column
            id={TAKEN} title="Completed" slim={!taken.length} dragging={!!drag} own={drag?.from === TAKEN} issues={drag?.previews.get(TAKEN) ?? NO_WARNINGS}
            credits={creditRange(taken, byCode)[0]} aside={`${showCredits(creditRange(taken, byCode))} cr`} footer={add("Add courses you've taken", onAddTaken)}
          >
            <AnimatePresence initial={false} mode="popLayout">{taken.map((c) => card(c, TAKEN))}</AnimatePresence>
          </Column>
          {plan.map((s) => {
            const credits = creditRange(s.courses, byCode);
            const over = credits[0] > maxCredits;
            return (
              <Column
                key={s.name} id={s.name} title={s.name} dragging={!!drag} own={drag?.from === s.name} issues={drag?.previews.get(s.name) ?? NO_WARNINGS}
                credits={credits[0]} limit={maxCredits}
                aside={<>
                  <span className={cn(over && 'font-semibold text-warn')}>{showCredits(credits)}{over && ` of ${maxCredits}`} cr</span>
                  {s === last && !s.courses.length && plan.length > 1 && (
                    <button aria-label={`Remove ${s.name}`} className="ml-1.5 rounded p-0.5 hover:bg-line hover:text-ink" onClick={() => onRemoveSemester(s.name)}><X size={13} /></button>
                  )}
                </>}
                footer={add(`Add a course to ${s.name}${room.has(s.name) ? `, ${room.get(s.name)} credits open` : ''}`, () => onAdd(s.name), room.get(s.name))}
              >
                <AnimatePresence initial={false} mode="popLayout">{s.courses.map((c) => card(c, s.name))}</AnimatePresence>
              </Column>
            );
          })}
          <motion.div {...GLIDE} className="self-start"><Button look="ghost" icon={<Plus size={14} />} className="!h-6" onClick={onAddSemester}>Add semester</Button></motion.div>
        </div>
      </LayoutGroup>
    </motion.div>
  );
}

const NO_WARNINGS: PlanWarning[] = [];
