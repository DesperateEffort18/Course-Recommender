import { useRef, useState } from 'react';
import { Download, FolderOpen } from 'lucide-react';
import { browserRemembers, type Saved } from '../lib/saveFile';
import { Button } from './ui';

interface Props {
  isEmpty: boolean;
  onSave: () => string;
  onRead: (text: string) => { saved: Saved; dropped: string[] } | null;
  onOpen: (saved: Saved) => void;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Keep a copy of everything as a file, or bring one back. */
export function SaveWork({ isEmpty, onSave, onRead, onOpen }: Props) {
  const [message, setMessage] = useState('');
  const [waiting, setWaiting] = useState<Saved | null>(null);
  const [remembers] = useState(browserRemembers);
  const input = useRef<HTMLInputElement>(null);

  const read = async (file: File | undefined) => {
    if (!file) return;
    setWaiting(null);
    const result = onRead(await file.text().catch(() => ''));
    if (input.current) input.current.value = '';
    if (!result) {
      setMessage(`${file.name} isn't a file saved from this app. Look for a name like course-plan-2027-01-15.json.`);
      return;
    }
    const { saved, dropped } = result;
    const lost = dropped.length ? ` Not in this year's guide, so left out: ${dropped.join(', ')}.` : '';
    const holds = [
      saved.choices.length === 1 ? '1 major or minor' : `${saved.choices.length} majors and minors`,
      `${count(saved.taken.length, 'course')} taken`,
      `${saved.plan.reduce((n, s) => n + s.courses.length, 0)} planned`,
    ].join(', ');
    if (isEmpty) {
      onOpen(saved);
      setMessage(`Opened ${file.name}: ${holds}.${lost}`);
    } else {
      setWaiting(saved);
      setMessage(`${file.name} has ${holds}.${lost} Opening it replaces everything you have here now.`);
    }
  };

  return (
    <div className="save">
      <p className="mb-3 text-soft">
        {remembers
          ? 'This browser remembers your choices when you close the page. Save a file to keep a copy, or to move to another computer or browser.'
          : 'This browser is blocking saved data, so your choices will be gone when you close the page. Save a file to keep them.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button icon={<Download size={14} />} disabled={isEmpty} onClick={() => setMessage(`Saved as ${onSave()}. Look in your Downloads folder.`)}>Save to a file</Button>
        <Button icon={<FolderOpen size={14} />} onClick={() => input.current?.click()}>Open a saved file</Button>
        <input ref={input} type="file" accept=".json,application/json" hidden aria-label="Saved file" onChange={(e) => read(e.target.files?.[0])} />
      </div>
      <p className="found mt-2.5 text-[13px] font-medium" role="status">{message}</p>
      {waiting && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button look="primary" onClick={() => { onOpen(waiting); setWaiting(null); setMessage('Opened your saved file.'); }}>Replace with this file</Button>
          <Button onClick={() => { setWaiting(null); setMessage(''); }}>Keep what I have</Button>
        </div>
      )}
    </div>
  );
}
