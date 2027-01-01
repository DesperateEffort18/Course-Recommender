import { AnimatePresence } from 'framer-motion';
import { useId, useMemo, useState } from 'react';
import { bySchool, findPrograms, searchTip } from '../lib/programs';
import type { Choice, Program } from '../lib/types';
import { CloseButton, cn, Collapse, Drop, Expand } from './ui';

interface Props {
  label: string;
  hint?: string;
  placeholder: string;
  programs: Program[];
  choices: Choice[];
  onChange: (choices: Choice[]) => void;
}

/** Type-ahead that adds majors or minors, with a degree or concentration choice for each one added. */
export function ProgramPicker({ label, hint, placeholder, programs, choices, onChange }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const picked = choices.filter((c) => programs.some((p) => p.id === c.id));

  const groups = useMemo(
    () => bySchool(findPrograms(programs.filter((p) => !choices.some((c) => c.id === p.id)), text)),
    [text, programs, choices],
  );
  const options = groups.flatMap(([, list]) => list);
  const tip = searchTip(text);

  const add = (p: Program) => {
    onChange([...choices, { id: p.id, option: 0 }]);
    setText('');
    setOpen(false);
    setActive(0);
  };

  return (
    <div className="program-picker">
      <div className="relative">
        <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{label}</label>
        {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
        <input
          id={id}
          className="field"
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={`${id}-list`}
          aria-describedby={hint ? `${id}-hint` : undefined}
          aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
          autoComplete="off"
          placeholder={placeholder}
          value={text}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { setOpen(false); return; }
            if (!options.length) return;
            const step = (n: number) => {
              setOpen(true);
              setActive(n);
              document.getElementById(`${id}-${n}`)?.scrollIntoView({ block: 'nearest' });
            };
            if (e.key === 'ArrowDown') step((active + 1) % options.length);
            else if (e.key === 'ArrowUp') step((active - 1 + options.length) % options.length);
            else if (e.key === 'Enter' && open) add(options[active]);
            else return;
            e.preventDefault();
          }}
        />
        <Expand open={open && !!tip} className="pt-1.5 text-[12.5px] text-soft">{tip}</Expand>
        <Drop open={open && options.length > 0} className="inset-x-0" inner={{ id: `${id}-list`, role: 'listbox', 'aria-label': label, className: 'max-h-80 overflow-y-auto' }}>
          {groups.map(([school, list]) => (
            <div key={school} role="group" aria-label={school || undefined}>
              {school && <p className="sticky -top-1 bg-surface px-2.5 pt-2.5 pb-1 text-[11.5px] font-semibold text-soft" aria-hidden="true">{school}</p>}
              {list.map((p) => {
                const i = options.indexOf(p);
                return (
                  <div
                    key={p.id}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    className={cn('rounded-lg px-2.5 py-1.5 text-[13px]', i === active && 'bg-sunken text-ink')}
                    onMouseDown={(e) => { e.preventDefault(); add(p); }}
                    onMouseMove={() => setActive(i)}
                  >
                    {p.name}
                  </div>
                );
              })}
            </div>
          ))}
        </Drop>
        <Expand open={open && !options.length} className="pt-1.5 text-[13px] text-soft">Nothing matches “{text}”. Clear the box to see the full list.</Expand>
      </div>
      <ul className="picked">
        <AnimatePresence initial={false}>
          {picked.map((c) => {
            const p = programs.find((x) => x.id === c.id)!;
            return (
              <Collapse as="li" key={c.id} className="pt-2">
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface py-1 pr-1 pl-3 text-[13px] font-medium">
                  <span className="mr-auto">{p.name}{p.kind === 'Associate' && ' (associate)'}</span>
                  {p.options && (
                    <select
                      className="h-8 max-w-full rounded-md border border-line bg-surface px-2 text-[12.5px] font-normal"
                      aria-label={`Degree or concentration for ${p.name}`}
                      value={c.option}
                      onChange={(e) => onChange(choices.map((x) => (x.id === c.id ? { ...x, option: Number(e.target.value) } : x)))}
                    >
                      {p.options.map((o, i) => <option key={o} value={i}>{o}</option>)}
                    </select>
                  )}
                  <CloseButton label={`Remove ${p.name}`} onClick={() => onChange(choices.filter((x) => x.id !== c.id))} />
                </div>
              </Collapse>
            );
          })}
        </AnimatePresence>
      </ul>
    </div>
  );
}
