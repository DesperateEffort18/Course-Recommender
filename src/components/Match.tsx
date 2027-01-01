import { motion } from 'framer-motion';
import type { Result } from '../lib/search';

const percent = (n: number) => `${Math.round(100 * Math.min(1, n))}%`;

function Meter({ name, hint, value }: { name: string; hint: string; value?: number }) {
  return (
    <div>
      <p className="flex justify-between"><span>{name} <span className="text-soft">{hint}</span></span><span className="font-mono">{value === undefined ? 'Loading' : value.toFixed(2)}</span></p>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken">
        <motion.div className="h-full rounded-full bg-soft" initial={{ width: 0 }} animate={{ width: percent(value ?? 0) }} transition={{ duration: 0.3 }} />
      </div>
    </div>
  );
}

function why(result: Result): string {
  if (result.matched.length) return `The title mentions ${result.matched.slice(0, 3).join(', ')}.`;
  return result.related ? `\u201c${result.related.title}\u201d is close in meaning to \u201c${result.related.query}\u201d.` : 'The description or subject is close to your search.';
}

/** How a course scored in the search it was opened from. */
export function Match({ result }: { result: Result }) {
  if (!result.match) return null;
  const { score, keyword, meaning } = result.match;
  return (
    <div className="grid gap-3 text-[13px]">
      <p><span className="font-mono text-base font-semibold">{percent(score)}</span> <span className="text-soft">match, the average of two scores</span></p>
      <Meter name="Keywords" hint="BM25" value={keyword} />
      <Meter name="Meaning" hint="word vectors" value={meaning} />
      <p className="text-soft">{why(result)}{result.inProgram && ' It\u2019s listed a little higher because your programs name it.'}{result.early && ' It\u2019s listed a little lower because you haven\u2019t finished its prerequisites.'}</p>
    </div>
  );
}
