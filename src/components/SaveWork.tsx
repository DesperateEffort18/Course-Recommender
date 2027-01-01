import { useRef, useState } from 'react';
import { Download, FileText, FolderOpen } from 'lucide-react';
import { browserRemembers, type Saved } from '../lib/saveFile';
import { Button, Expand } from './ui';

interface Props {
  isEmpty: boolean;
  hasCourses: boolean;
  onPdf: () => void;
  onSave: () => string;
  onRead: (text: string) => { saved: Saved; dropped: string[] } | null;
  onOpen: (saved: Saved) => void;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Keep a copy of everything as a file, or bring one back. */
export function SaveWork({ isEmpty, hasCourses, onPdf, onSave, onRead, onOpen }: Props) {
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
      setMessage(`${file.name} isn't a file saved from this app. Look for a name like course-plan-backup-2027-01-15.json.`);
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
      <p className="mb-3 text-soft">Download your plan as a PDF to read, print or bring to your advisor.</p>
      <Button icon={<FileText size={14} />} disabled={!hasCourses} onClick={onPdf}>Download plan (PDF)</Button>
      <p className="mt-5 mb-3 text-soft">
        {remembers
          ? 'This browser remembers your choices when you close the page. Moving to another computer or browser? Save a backup here and open it there.'
          : 'This browser is blocking saved data, so your choices will be gone when you close the page. Save a backup to keep them. Only this app can open it.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button icon={<Download size={14} />} disabled={isEmpty} onClick={() => setMessage(`Saved as ${onSave()}. Look in your Downloads folder.`)}>Save a backup</Button>
        <Button icon={<FolderOpen size={14} />} onClick={() => input.current?.click()}>Open a backup</Button>
        <input ref={input} type="file" accept=".json,application/json" hidden aria-label="Saved file" onChange={(e) => read(e.target.files?.[0])} />
      </div>
      <div className="found text-[13px] font-medium" role="status"><Expand open={!!message} className="pt-2.5">{message}</Expand></div>
      <Expand open={!!waiting} className="pt-2.5">
        {waiting && <div className="flex flex-wrap gap-2">
          <Button look="primary" onClick={() => { onOpen(waiting); setWaiting(null); setMessage('Opened your backup.'); }}>Replace with this backup</Button>
          <Button onClick={() => { setWaiting(null); setMessage(''); }}>Keep what I have</Button>
        </div>}
      </Expand>
    </div>
  );
}
