import { useRef, useState } from 'react';
import { fileText } from '../lib/pdf';
import { readTranscript, type Outcome, type Transcript } from '../lib/transcript';
import type { Course } from '../lib/types';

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
      <label htmlFor="transcript">Upload your transcript</label>
      <input
        ref={input} id="transcript" type="file" accept=".pdf,.txt,application/pdf,text/plain" disabled={reading}
        aria-describedby="transcript-help" onChange={(e) => readFile(e.target.files?.[0])}
      />
      <p className="hint" id="transcript-help">
        In SPIRE, go to Academics, Transcript Request, View Unofficial Transcript, and save it as a PDF. It's read on your device and never uploaded.
      </p>
      <details>
        <summary>Paste it instead</summary>
        <textarea aria-label="Transcript text or course codes" rows={3} value={pasted} placeholder="ECON 103, CICS 110, ENGLWRIT 112" onChange={(e) => setPasted(e.target.value)} />
        <button className="quiet" disabled={!pasted.trim()} onClick={() => review(pasted)}>Find courses</button>
      </details>
      <p className="found" role="status">{message}</p>

      {found && (
        <div className="review">
          {GROUPS.map(([outcome, title]) => {
            const list = found.courses.filter((c) => c.outcome === outcome);
            return list.length > 0 && (
              <fieldset key={outcome}>
                <legend>{title}</legend>
                {list.map(({ code, grade }) => (
                  <label key={code}>
                    <input
                      type="checkbox" checked={ticked.has(code)}
                      onChange={() => setTicked((old) => {
                        const next = new Set(old);
                        if (!next.delete(code)) next.add(code);
                        return next;
                      })}
                    />
                    <span><b>{code}</b> {byCode.get(code)?.title}{grade && <span className="muted"> {grade}</span>}</span>
                  </label>
                ))}
              </fieldset>
            );
          })}
          {found.unknown.length > 0 && (
            <p className="hint">Not in this year's guide, so not added: {found.unknown.join(', ')}. Ask your advisor what they count for.</p>
          )}
          <div className="row">
            <button className="primary" disabled={!ticked.size} onClick={add}>Add {ticked.size} {ticked.size === 1 ? 'course' : 'courses'}</button>
            <button className="quiet" onClick={() => { setFound(null); setMessage(''); }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
