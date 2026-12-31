import { useId, useMemo, useState } from 'react';
import type { Choice, Program } from '../lib/types';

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

  const options = useMemo(() => {
    const q = text.trim().toLowerCase();
    return programs
      .filter((p) => !choices.some((c) => c.id === p.id) && p.name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)));
  }, [text, programs, choices]);

  const add = (p: Program) => {
    onChange([...choices, { id: p.id, option: 0 }]);
    setText('');
    setOpen(false);
    setActive(0);
  };

  return (
    <div className="program-picker">
      <div className="picker">
        <label htmlFor={id}>{label}</label>
        {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
        <input
          id={id}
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
        {open && options.length > 0 && (
          <ul id={`${id}-list`} role="listbox" aria-label={label} className="tall">
            {options.map((p, i) => (
              <li
                key={p.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); add(p); }}
                onMouseMove={() => setActive(i)}
              >
                {p.name}{p.kind === 'Associate' && <span className="muted"> associate degree</span>}
              </li>
            ))}
          </ul>
        )}
        {open && !options.length && <p className="no-match">Nothing matches “{text}”.</p>}
      </div>
      {picked.length > 0 && (
        <ul className="picked">
          {picked.map((c) => {
            const p = programs.find((x) => x.id === c.id)!;
            return (
              <li key={c.id}>
                <span>{p.name}{p.kind === 'Associate' && ' (associate)'}</span>
                {p.options && (
                  <select
                    aria-label={`Degree or concentration for ${p.name}`}
                    value={c.option}
                    onChange={(e) => onChange(choices.map((x) => (x.id === c.id ? { ...x, option: Number(e.target.value) } : x)))}
                  >
                    {p.options.map((o, i) => <option key={o} value={i}>{o}</option>)}
                  </select>
                )}
                <button className="x" aria-label={`Remove ${p.name}`} onClick={() => onChange(choices.filter((x) => x.id !== c.id))}>×</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
