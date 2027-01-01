import { AnimatePresence } from 'framer-motion';
import { PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { programName } from '../lib/explain';
import { DEGREE_CREDITS } from '../lib/plan';
import { progress, type ProgramStatus, type Row } from '../lib/requirements';
import { Bar, Button, cn, Collapse, Ring } from './ui';

interface Props {
  collapsed: boolean;
  /** Missing on phones, where the sidebar is a sheet with its own close button. */
  onCollapse?: () => void;
  statuses: ProgramStatus[];
  genEd: Row[];
  taken: Set<string>;
  credits: { taken: number; planned: number };
  /** Whether to track Gen Eds and the 120 credits of a bachelor's degree. */
  wholeDegree: boolean;
  onProgram: (id: string) => void;
  onProfile: (section: string) => void;
}

type Count = { taken: number; filled: number; need: number };

function Item({ count, name, unit = '', collapsed, onClick }: { count: Count; name: string; unit?: string; collapsed: boolean; onClick: () => void }) {
  const { taken, filled, need } = count;
  const detail = need ? `${taken} of ${need}${unit} done, ${Math.max(0, filled - taken)} planned` : 'No published course list';
  return (
    <Collapse as="li">
      <button onClick={onClick} title={collapsed ? `${name}: ${detail}` : detail} className={cn('w-full rounded-lg text-left transition-colors hover:bg-sunken', collapsed ? 'grid place-items-center p-1.5' : 'px-2 py-2.5')}>
        {collapsed ? <Ring {...count} size={40} label={`${name}: ${detail}`} /> : (
          <>
            <span className="mb-2 flex items-baseline justify-between gap-3">
              <span className="text-[13px] leading-snug font-medium text-pretty text-ink">{name}</span>
              {need > 0 && <span className="shrink-0 font-mono text-[12px] text-soft" aria-hidden="true">{taken}/{need}</span>}
            </span>
            <Bar {...count} label={detail} />
          </>
        )}
      </button>
    </Collapse>
  );
}

/** How far along the degree is, and nothing else. */
export function Sidebar({ collapsed, onCollapse, statuses, genEd, taken, credits, wholeDegree, onProgram, onProfile }: Props) {
  const count = (rows: Row[]): Count => {
    const [filled, need] = progress(rows);
    return { taken: progress(rows, (c) => taken.has(c))[0], filled, need };
  };
  return (
    <div className="flex h-full flex-col overflow-y-auto p-3">
      <div className={cn('flex items-center pb-2', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && <h2 className="px-2 text-sm font-semibold text-ink">Degree progress</h2>}
        {onCollapse && (
          <Button
            look="ghost" className="!size-7" icon={collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} onClick={onCollapse}
          />
        )}
      </div>
      <ul className="grid gap-1">
        <AnimatePresence initial={false}>
          {wholeDegree && (
            <Item
              key="credits" count={{ taken: credits.taken, filled: credits.taken + credits.planned, need: DEGREE_CREDITS }} unit=" credits" name="Credits" collapsed={collapsed}
              onClick={() => onProfile('timeline')}
            />
          )}
          {statuses.map((s) => <Item key={s.program.id} count={count(s.rows)} name={programName(s.program)} collapsed={collapsed} onClick={() => onProgram(s.program.id)} />)}
          {wholeDegree && <Item key="gen" count={count(genEd)} name="General Education" collapsed={collapsed} onClick={() => onProgram('gen')} />}
        </AnimatePresence>
      </ul>
      <Button look="ghost" icon={<Plus size={14} />} className={cn('mt-2', collapsed ? 'mx-auto' : 'w-full !justify-start !px-2')} aria-label="Add a major or minor" onClick={() => onProfile('programs')}>
        {collapsed ? null : 'Add a major or minor'}
      </Button>
      {!collapsed && <p className="mt-auto px-2 pt-6 pb-1 text-[12px] text-soft">Not a degree audit. Check SPIRE and your advisor.</p>}
    </div>
  );
}
