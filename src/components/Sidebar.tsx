import { CalendarRange, GraduationCap, Heart, ListChecks, PanelLeftClose, PanelLeftOpen, Plus, type LucideIcon } from 'lucide-react';
import { programName } from '../lib/explain';
import { progress, type ProgramStatus, type Row } from '../lib/requirements';
import type { Goals } from '../lib/types';
import { Button, cn, Ring } from './ui';

interface Props {
  collapsed: boolean;
  /** Missing on phones, where the sidebar is a sheet with its own close button. */
  onCollapse?: () => void;
  statuses: ProgramStatus[];
  genEd: Row[];
  taken: string[];
  credits: { taken: number; planned: number };
  goals: Goals;
  /** Whether to track Gen Eds and the 120 credits of a bachelor's degree. */
  wholeDegree: boolean;
  onProgram: (id: string) => void;
  onProfile: (section: string) => void;
}

function Item({ ring, name, detail, collapsed, onClick }: { ring: [number, number, number]; name: string; detail: string; collapsed: boolean; onClick: () => void }) {
  const [taken, filled, need] = ring;
  return (
    <li>
      <button onClick={onClick} title={collapsed ? `${name}: ${detail}` : undefined} className={cn('flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-sunken', collapsed && 'justify-center !p-1.5')}>
        <Ring taken={taken} filled={filled} need={need} size={collapsed ? 40 : 44} label={`${name}: ${detail}`} />
        {!collapsed && (
          <span className="min-w-0">
            <span className="block text-[13px] leading-snug font-medium text-pretty">{name}</span>
            <span className="block text-[11.5px] text-faint">{detail}</span>
          </span>
        )}
      </button>
    </li>
  );
}

function Fact({ icon: Icon, name, value, collapsed, onClick }: { icon: LucideIcon; name: string; value: string; collapsed: boolean; onClick: () => void }) {
  return (
    <li>
      <button onClick={onClick} aria-label={`${name}: ${value}. Edit`} title={collapsed ? `${name}: ${value}` : undefined} className={cn('flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-sunken', collapsed && 'justify-center !p-2')}>
        <Icon size={15} className="mt-0.5 shrink-0 text-faint" />
        {!collapsed && <span className="min-w-0"><span className="block text-[13px] font-medium">{name}</span><span className="line-clamp-2 text-[11.5px] text-faint">{value}</span></span>}
      </button>
    </li>
  );
}

export function Sidebar({ collapsed, onCollapse, statuses, genEd, taken, credits, goals, wholeDegree, onProgram, onProfile }: Props) {
  const isTaken = (c: string) => taken.includes(c);
  const heading = (text: string) => !collapsed && <h2 className="px-2 pb-1 text-[11.5px] font-semibold text-faint">{text}</h2>;
  const rows = (list: Row[]): [number, number, number] => {
    const [filled, need] = progress(list);
    return [progress(list, isTaken)[0], filled, need];
  };
  const say = ([done, filled, need]: [number, number, number]) =>
    !need ? 'No published course list' : `${done} of ${need} done${filled > done ? `, ${filled - done} planned` : ''}`;
  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-3">
      <section>
        <div className={cn('flex items-center', collapsed ? 'justify-center pb-2' : 'justify-between')}>
          {heading('Majors and minors')}
          {onCollapse && (
            <Button
              look="ghost" className="hidden !size-7 lg:inline-flex" icon={collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} onClick={onCollapse}
            />
          )}
        </div>
        <ul>
          {statuses.map((s) => {
            const ring = rows(s.rows);
            return <Item key={s.program.id} ring={ring} name={programName(s.program)} detail={say(ring)} collapsed={collapsed} onClick={() => onProgram(s.program.id)} />;
          })}
          {wholeDegree && (() => {
            const ring = rows(genEd);
            return <Item ring={ring} name="General Education" detail={say(ring)} collapsed={collapsed} onClick={() => onProgram('gen')} />;
          })()}
          {wholeDegree && (
            <Item
              ring={[credits.taken, credits.taken + credits.planned, 120]} name="Degree credits" collapsed={collapsed}
              detail={`${credits.taken} earned, ${credits.planned} planned of 120`} onClick={() => onProfile('timeline')}
            />
          )}
        </ul>
        <Button look="ghost" icon={<Plus size={14} />} className={cn('mt-1', collapsed ? 'mx-auto flex' : 'w-full !justify-start !px-2')} aria-label="Add a major or minor" onClick={() => onProfile('programs')}>
          {collapsed ? null : 'Add a major or minor'}
        </Button>
      </section>
      <section>
        {heading('About you')}
        <ul>
          <Fact icon={ListChecks} name="Courses taken" value={taken.length ? `${taken.length} ${taken.length === 1 ? 'course' : 'courses'}` : 'Upload a transcript or add them'} collapsed={collapsed} onClick={() => onProfile('taken')} />
          <Fact icon={Heart} name="Interests" value={goals.interests.join(', ') || 'None yet'} collapsed={collapsed} onClick={() => onProfile('interests')} />
          <Fact icon={CalendarRange} name="Timeline" value={`${goals.start} to ${goals.finish}, up to ${goals.maxCredits} credits`} collapsed={collapsed} onClick={() => onProfile('timeline')} />
        </ul>
      </section>
      {!collapsed && (
        <p className="mt-auto flex gap-2 px-2 pb-1 text-[11.5px] leading-4 text-faint">
          <GraduationCap size={14} className="shrink-0" />
          <span>A student project, not a degree audit. Check SPIRE and your advisor before registering.</span>
        </p>
      )}
    </div>
  );
}
