import { useId, useMemo, useState } from 'react';
import type { Course } from '../lib/types';

interface Props {
  label: string;
  courses: Course[];
  exclude: Set<string>;
  placeholder: string;
  onPick: (code: string) => void;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Type-ahead for a course code or title. Arrow keys and Enter work. */
export function CoursePicker({ label, courses, exclude, placeholder, onPick }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);

  const options = useMemo(() => {
    const q = squash(text);
    if (q.length < 2) return [];
    const starts: Course[] = [];
    const contains: Course[] = [];
    for (const c of courses) {
      if (exclude.has(c.code)) continue;
      if (squash(c.code).startsWith(q)) starts.push(c);
      else if (squash(c.code + c.title).includes(q)) contains.push(c);
    }
    return [...starts, ...contains].slice(0, 7);
  }, [text, courses, exclude]);

  const pick = (c: Course) => {
    onPick(c.code);
    setText('');
    setActive(0);
  };

  return (
    <div className="picker">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={options[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (!options.length) return;
          if (e.key === 'ArrowDown') setActive((active + 1) % options.length);
          else if (e.key === 'ArrowUp') setActive((active - 1 + options.length) % options.length);
          else if (e.key === 'Enter') pick(options[active]);
          else if (e.key === 'Escape') setText('');
          else return;
          e.preventDefault();
        }}
      />
      {options.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label={label}>
          {options.map((c, i) => (
            <li
              key={c.code}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(c);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <b>{c.code}</b> {c.title}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
