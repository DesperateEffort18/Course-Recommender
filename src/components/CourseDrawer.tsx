import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Check, Circle, CircleCheck, CircleDashed, Clock, ExternalLink, Lock, LockOpen, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Reason } from '../lib/explain';
import { courseGraph, type GraphNode, type Links, type NodeState } from '../lib/graph';
import { doubleCounts, type Bucket } from '../lib/overlap';
import type { Result } from '../lib/search';
import { showCredits, type Semester } from '../lib/plan';
import type { Course } from '../lib/types';
import { TAKEN } from './Board';
import { Match } from './Match';
import { Badge, Button, CloseButton, cn, Code, Collapse, EASE, Expand } from './ui';

const LOOKS: Record<NodeState, { icon: LucideIcon; text: string; style: string }> = {
  this: { icon: Circle, text: 'This course', style: 'border-ink bg-ink text-canvas' },
  taken: { icon: Check, text: 'Taken', style: 'border-line bg-sunken text-body' },
  planned: { icon: Clock, text: 'Planned', style: 'border-edge/60 bg-surface text-ink' },
  late: { icon: TriangleAlert, text: 'Out of order', style: 'border-warn-line bg-warn-soft text-warn' },
  needed: { icon: CircleDashed, text: 'Not planned', style: 'border-warn-line bg-warn-soft text-warn' },
  open: { icon: LockOpen, text: 'Unlocked', style: 'border-line bg-surface text-body' },
  locked: { icon: Lock, text: 'Locked', style: 'border-dashed border-line bg-sunken text-soft' },
};
const W = 116, H = 46, GAP_X = 10, GAP_Y = 10, BETWEEN = 34, PER_ROW = 4, WIDTH = PER_ROW * W + (PER_ROW + 1) * GAP_X;

function PrereqGraph({ code, layers, edges, planned, byCode, onOpen }: ReturnType<typeof courseGraph> & { code: string; planned: Map<string, string>; byCode: Map<string, Course>; onOpen: (code: string) => void }) {
  const [all, setAll] = useState(false);
  const after = layers[3];
  const shown = [...layers.slice(0, 3), all ? after : after.slice(0, 8)].filter((l) => l.length);
  /** `top` is the first row of the layer, when the node is in a later one. */
  const at = new Map<string, { x: number; y: number; top?: number; node: GraphNode }>();
  let y = 0;
  for (const layer of shown) {
    const top = y;
    for (let i = 0; i < layer.length; i += PER_ROW) {
      const row = layer.slice(i, i + PER_ROW);
      const left = (WIDTH - row.length * W - (row.length - 1) * GAP_X) / 2;
      row.forEach((node, j) => at.set(node.code, { x: left + j * (W + GAP_X), y, top: i ? top : undefined, node }));
      y += H + GAP_Y;
    }
    y += BETWEEN - GAP_Y;
  }
  const height = y - BETWEEN;
  return (
    <div>
      <div className="overflow-x-auto">
        <motion.div className="relative mx-auto overflow-hidden" style={{ width: WIDTH }} initial={false} animate={{ height }} transition={EASE}>
          <svg width={WIDTH} height={height} className="absolute inset-0" aria-hidden="true">
            {edges.map((e) => {
              const a = at.get(e.from), b = at.get(e.to);
              if (!a || !b) return null;
              const x1 = a.x + W / 2, y1 = a.y + H, x2 = b.top === undefined ? b.x + W / 2 : b.x - GAP_X / 2, y2 = b.top ?? b.y, mid = (y1 + y2) / 2;
              // Later rows are reached through the gap beside them, so lines never cross a course.
              const tail = b.top === undefined ? '' : ` V${b.y + H / 2} H${b.x}`;
              const lit = ['taken', 'planned', 'this'].includes(a.node.state) && b.node.state !== 'locked';
              return (
                <motion.path
                  key={`${e.from}>${e.to}`} d={`M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}${tail}`} fill="none" strokeWidth={1.5}
                  stroke={lit ? 'var(--soft)' : 'var(--edge)'} strokeOpacity={lit ? 0.9 : 0.5} strokeDasharray={e.usual ? '4 4' : undefined}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }}
                />
              );
            })}
          </svg>
          {[...at.values()].map(({ x, y: top, node }) => {
            const look = LOOKS[node.state];
            const text = node.state === 'planned' ? planned.get(node.code) ?? look.text : look.text;
            const detail = [byCode.get(node.code)?.title, node.needs && `Also needs ${node.needs}`, node.instead.length && `Or ${node.instead.join(', ')}`].filter(Boolean).join('. ');
            return (
              <motion.button
                key={node.code} disabled={node.code === code || !byCode.has(node.code)} title={detail} aria-label={`${node.code}, ${text}. ${detail}`} onClick={() => onOpen(node.code)}
                initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} style={{ left: x, top, width: W, height: H }}
                className={cn('absolute flex flex-col items-center justify-center rounded-lg border transition-shadow enabled:hover:shadow-md disabled:!cursor-default', look.style)}
              >
                <Code className="!text-[11.5px]">{node.code}{node.instead.length > 0 && <span className="font-normal"> +{node.instead.length}</span>}</Code>
                <span className="flex items-center gap-1 text-[10.5px]"><look.icon size={10} />{text}</span>
              </motion.button>
            );
          })}
        </motion.div>
      </div>
      {after.length > 8 && <Button look="link" className="mt-3" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${after.length} courses it leads to`}</Button>}
      <p className="mt-3 text-[12px] text-soft">
        {[layers[0], layers[1]].some((l) => l.some((n) => n.instead.length)) && '+ means another course would also do. '}
        {edges.some((e) => e.usual) && 'Dashed lines show the usual order, which the guide doesn\u2019t state as a rule. '}
        {after.some((n) => n.state === 'locked') && 'Locked courses need more than this one.'}
      </p>
    </div>
  );
}

interface Props {
  /** The search result it was opened from, to explain the match. */
  result?: Result;
  course: Course;
  byCode: Map<string, Course>;
  links: Links;
  taken: Set<string>;
  plan: Semester[];
  planned: Map<string, string>;
  buckets: Bucket[];
  reasons: Reason[];
  issues: string[];
  swaps: Course[];
  genEdNames: Record<string, string>;
  semesters: string[];
  hasPrograms: boolean;
  canGoBack: boolean;
  onBack: () => void;
  onClose: () => void;
  onOpen: (code: string) => void;
  onMove: (code: string, to: string) => void;
  onSwap: (from: string, to: string) => void;
}

/** A long description starts out short. */
function About({ text }: { text: string }) {
  const [all, setAll] = useState(text.length < 320);
  return (
    <>
      {/* Four lines of 21px until it's opened. */}
      <motion.div className="overflow-hidden" initial={false} animate={{ height: all ? 'auto' : 84 }} transition={EASE}><p className={cn('text-body', !all && 'line-clamp-4')}>{text}</p></motion.div>
      <Expand open={!all} className="pt-1"><Button look="link" onClick={() => setAll(true)}>Read more</Button></Expand>
    </>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="border-t border-line px-6 py-6"><h3 className="mb-3 text-[13px] font-semibold">{title}</h3>{children}</section>
);

export function CourseDrawer(props: Props) {
  const { result, course, byCode, links, taken, plan, planned, buckets, reasons, issues, swaps, genEdNames, semesters, hasPrograms, canGoBack, onBack, onClose, onOpen, onMove, onSwap } = props;
  const { code } = course;
  const graph = useMemo(
    () => courseGraph(code, byCode, links, taken, new Map(plan.flatMap((s, i) => s.courses.map((c) => [c, i] as const)))),
    [code, byCode, links, taken, plan],
  );
  const place = taken.has(code) ? TAKEN : planned.get(code) ?? '';
  const doubles = doubleCounts(buckets);
  const linked = graph.layers.some((l, i) => i !== 2 && l.length);
  const description = course.description?.replace(/\s*Prerequisites?:.*$/, '');
  const season = course.offered?.length ? `Listed for ${course.offered.at(-1)}` : course.terms?.length ? `Usually ${course.terms.join(' and ').toLowerCase()}` : undefined;
  return (
    <>
      <header className="flex items-center gap-1 border-b border-line py-3 pr-3 pl-6">
        {canGoBack && <Button look="ghost" className="-ml-2" icon={<ArrowLeft size={16} />} aria-label="Back to the previous course" onClick={onBack} />}
        <Code className="!text-[14px]">{code}</Code>
        <span className="ml-2 font-mono text-[12px] text-soft">{showCredits(course.credits)} credits</span>
        <span className="ml-auto" /><CloseButton onClick={onClose} />
      </header>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={code} className="flex-1 overflow-y-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }}>
          <div className="p-6">
            <h2 className="text-lg leading-snug font-semibold tracking-tight text-balance">{course.title}</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {doubles.length > 0 && <Badge>Double-count</Badge>}
              {season && <Badge>{season}</Badge>}
              {course.genEd?.map((g) => <Badge key={g}>{genEdNames[g]}</Badge>)}
            </div>
            <AnimatePresence initial={false}>
              {issues.map((t) => <Collapse key={t} className="pt-3"><p className="flex gap-2 rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-[13px] font-medium text-warn"><TriangleAlert size={14} className="mt-0.5 shrink-0" />{code} {t}</p></Collapse>)}
            </AnimatePresence>
            {reasons.length > 0 && <p className="mt-3 text-[13px] text-soft">{reasons.map((r) => r.text).join('. ')}.</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <select aria-label={`Where ${code} goes`} value={place} onChange={(e) => onMove(code, e.target.value)} className="h-9 min-w-44 flex-1 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium">
                <option value="">{place ? 'Remove from plan' : 'Add to a semester'}</option>
                <option value={TAKEN}>Completed</option>
                {semesters.map((s) => <option key={s}>{s}</option>)}
              </select>
              {place !== TAKEN && <Button className="!h-9" icon={<Check size={14} />} onClick={() => onMove(code, TAKEN)}>I took this</Button>}
            </div>
          </div>

          <Section title="About">
            <About key={code} text={description ?? 'The guide doesn\u2019t publish a description for this course.'} />
            {course.instructor && <p className="mt-2 text-soft">Taught by {course.instructor}.</p>}
            <p className="mt-3"><a href={course.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-medium">Open the official page <ExternalLink size={13} /></a></p>
          </Section>

          {result?.match && <Section title="Match with your search"><Match result={result} /></Section>}

          <Section title="Prerequisites and what it opens up">
            {linked ? <PrereqGraph key={code} code={code} {...graph} planned={planned} byCode={byCode} onOpen={onOpen} /> : <p className="text-soft">Nothing in the guide links this course to others.</p>}
            {course.prereq ? <p className="mt-3 rounded-lg bg-sunken px-3 py-2 text-[12.5px] text-soft"><b className="font-medium text-ink">Official wording:</b> {course.prereq}</p>
              : <p className="mt-2 text-[12.5px] text-soft">The guide doesn't list prerequisites for this course, so check SPIRE.</p>}
          </Section>

          <Section title="Requirements it fulfills">
            {buckets.length ? (
              <ul className="grid gap-2">
                {buckets.map((b) => (
                  <li key={b.key} className="flex gap-2.5">
                    {b.state === 'counts' ? <CircleCheck size={16} className="mt-0.5 shrink-0 text-body" /> : <CircleDashed size={16} className="mt-0.5 shrink-0 text-soft" />}
                    <span className={cn('flex-1 leading-snug', b.state === 'full' && 'text-soft')}><span className="block text-[12px] text-soft">{b.owner}</span>{b.label}</span>
                    <span><Badge>{b.state === 'counts' ? 'Counts' : 'Already filled'}</Badge></span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-soft">{hasPrograms ? 'It doesn\u2019t fill a listed requirement, but it can count as a free elective.' : 'Add a major or minor to see what it counts for.'}</p>}
            {doubles.length > 0 && <p className="mt-3 text-[12px] text-soft">Programs can limit how many courses count twice, so check with your advisor.</p>}
          </Section>

          {swaps.length > 0 && (
            <Section title="Swap for something else">
              <ul className="grid gap-1.5">
                {swaps.map((c) => (
                  <li key={c.code}><button onClick={() => onSwap(code, c.code)} className="flex w-full items-baseline gap-2.5 rounded-lg border border-line px-3 py-2 text-left transition-colors hover:bg-sunken"><Code className="shrink-0">{c.code}</Code><span className="text-[13px]">{c.title}</span></button></li>
                ))}
              </ul>
            </Section>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );
}
