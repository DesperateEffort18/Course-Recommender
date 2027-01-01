import { useRef, useState } from 'react';
import { fileText } from '../lib/pdf';
import { readTranscript, type Outcome, type Transcript } from '../lib/transcript';
import type { Course } from '../lib/types';
import { Button, Code, Disclosure, Expand } from './ui';

interface Props {
  byCode: Map<string, Course>;
  taken: string[];
  hasPlan: boolean;
  onAdd: (codes: string[]) => void;
}

const GROUPS: [Outcome, string][] = [
  ['passed', 'Finished'],
  ['in progress', 'In progress (counts as taken, so untick any you might not pass)'],
  ['no credit', 'No credit yet, such as withdrawn or failed'],
];

/** Finds courses in a transcript and lets the student check the list before adding it. */
export function TranscriptImport({ byCode, taken, hasPlan, onAdd }: Props) {
  const [found, setFound] = useState<Transcript | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState('');
  const [reading, setReading] = useState(false);
  const [pasted, setPasted] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const review = (text: string) => {
    const result = readTranscript(text, byCode);
    const fresh = result.courses.filter((c) => !taken.includes(c.code));
    const skipped = result.courses.length - fresh.length;
    setFound(fresh.length ? { ...result, courses: fresh } : null);
    setTicked(new Set(fresh.filter((c) => c.outcome !== 'no credit').map((c) => c.code)));
    setMessage(
      !result.courses.length ? 'No UMass course codes found. They look like ECON 103.'
      : !fresh.length ? 'Every course here is already in your list.'
      : `Found ${fresh.length} ${fresh.length === 1 ? 'course' : 'courses'}${skipped ? `, plus ${skipped} you already added` : ''}. Check the list, then add it.`,
    );
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setFound(null);
    setReading(true);
    setMessage('Reading your transcript…');
    try {
      const text = await fileText(file);
      if (text.trim()) review(text);
      else setMessage('This PDF is a picture, so its text can\u2019t be read. Save it from SPIRE as a PDF, or paste the text instead.');
    } catch {
      setMessage('This file couldn\u2019t be read. Try saving the transcript as a PDF again, or paste the text instead.');
    } finally {
      setReading(false);
      if (input.current) input.current.value = '';
    }
  };

  const add = () => {
    const codes = [...ticked];
    onAdd(codes);
    setFound(null);
    setPasted('');
    setMessage(`Added ${codes.length} ${codes.length === 1 ? 'course' : 'courses'}.${hasPlan ? ' Rebuild your plan to use them.' : ''}`);
  };

  return (
    <div className="transcript">
      <label htmlFor="transcript" className="mb-1.5 block text-[13px] font-medium">Upload your transcript</label>
      <input
        ref={input} id="transcript" type="file" className="block w-full text-[13px] text-soft file:mr-3 file:h-9 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-line file:bg-surface file:px-3.5 file:text-[13px] file:font-medium file:text-ink hover:file:bg-sunken" accept=".pdf,.txt,application/pdf,text/plain" disabled={reading}
        aria-describedby="transcript-help" onChange={(e) => readFile(e.target.files?.[0])}
      />
      <p className="mt-2 text-[12.5px] text-soft" id="transcript-help">
        In SPIRE, go to Academics, Transcript Request, View Unofficial Transcript, and save it as a PDF. It's read on your device and never uploaded.
      </p>
      <Disclosure label="Paste it instead" className="mt-2">
        <textarea className="field mt-2 mb-1.5" aria-label="Transcript text or course codes" rows={3} value={pasted} placeholder="ECON 103, CICS 110, ENGLWRIT 112" onChange={(e) => setPasted(e.target.value)} />
        <Button disabled={!pasted.trim()} onClick={() => review(pasted)}>Find courses</Button>
      </Disclosure>
      <div className="found text-[13px] font-medium" role="status"><Expand open={!!message} className="pt-2">{message}</Expand></div>

      <Expand open={!!found} className="pt-3">
        {found && <div className="review grid gap-4 rounded-xl border border-line bg-surface p-4">
          {GROUPS.map(([outcome, title]) => {
            const list = found.courses.filter((c) => c.outcome === outcome);
            return list.length > 0 && (
              <fieldset key={outcome}>
                <legend className="mb-1.5 text-[13px] font-semibold">{title}</legend>
                {list.map(({ code, grade }) => (
                  <label key={code} className="flex items-baseline gap-2.5 py-1 text-[13px]">
                    <input
                      className="relative top-0.5 size-4 shrink-0 accent-ink" type="checkbox" checked={ticked.has(code)}
                      onChange={() => setTicked((old) => {
                        const next = new Set(old);
                        if (!next.delete(code)) next.add(code);
                        return next;
                      })}
                    />
                    <span><Code>{code}</Code> {byCode.get(code)?.title}{grade && <span className="font-mono text-[12px] text-soft"> {grade}</span>}</span>
                  </label>
                ))}
              </fieldset>
            );
          })}
          {found.unknown.length > 0 && (
            <p className="text-[12.5px] text-soft">Not in this year's guide, so not added: {found.unknown.join(', ')}. Ask your advisor what they count for.</p>
          )}
          <div className="flex gap-2">
            <Button look="primary" disabled={!ticked.size} onClick={add}>Add {ticked.size} {ticked.size === 1 ? 'course' : 'courses'}</Button>
            <Button onClick={() => { setFound(null); setMessage(''); }}>Cancel</Button>
          </div>
        </div>}
      </Expand>
    </div>
  );
}
