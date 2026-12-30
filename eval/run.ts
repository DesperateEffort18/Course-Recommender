/** Compare the ranking with plain keyword counting, which is what version 1 fell back to. */
import { readFileSync } from 'node:fs';
import { CourseSearch, Vectors } from '../src/lib/search';
import type { CatalogData, Course } from '../src/lib/types';
import { QUERIES } from './queries';

const load = (name: string) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const data: CatalogData = load('courses');

function keywordCount(query: string): Course[] {
  const words = query.toLowerCase().split(',').map((w) => w.trim());
  return data.courses
    .map((c) => {
      const text = `${c.title} ${c.description ?? ''}`.toLowerCase();
      return { c, n: words.reduce((sum, w) => sum + text.split(w).length - 1, 0) };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.c);
}

const lexical = new CourseSearch(data.courses, data.subjects);
const full = new CourseSearch(data.courses, data.subjects);
full.vectors = new Vectors(load('vectors'));

const systems: Record<string, (q: string) => Course[]> = {
  'Keyword count (v1 fallback)': keywordCount,
  'BM25 only': (q) => lexical.search(q, {}, 10).map((r) => r.course),
  'BM25 + word vectors': (q) => full.search(q, {}, 10).map((r) => r.course),
};

const verbose = process.argv.includes('--verbose');
console.log(`${QUERIES.length} queries over ${data.courses.length} courses\n`);
console.log('| Ranking | Precision@5 | Precision@10 | No relevant result in top 5 |');
console.log('| --- | --- | --- | --- |');
for (const [name, run] of Object.entries(systems)) {
  let p5 = 0, p10 = 0, empty = 0;
  for (const { query, relevant } of QUERIES) {
    const hits = run(query).slice(0, 10).map((c) => relevant.test(`${c.code} ${c.title}`));
    const at = (k: number) => hits.slice(0, k).filter(Boolean).length / k;
    p5 += at(5);
    p10 += at(10);
    if (!hits.slice(0, 5).some(Boolean)) empty++;
  }
  const pct = (x: number) => `${Math.round((100 * x) / QUERIES.length)}%`;
  console.log(`| ${name} | ${pct(p5)} | ${pct(p10)} | ${empty} of ${QUERIES.length} |`);
}
if (verbose) {
  for (const { query, relevant } of QUERIES) {
    console.log(`\n${query}`);
    for (const r of full.search(query, {}, 6))
      console.log(`  ${relevant.test(`${r.course.code} ${r.course.title}`) ? '+' : '-'} ${r.score.toFixed(2)} ${r.course.code} ${r.course.title}${r.related ? `  [${r.related.query}~${r.related.title}]` : ''}`);
  }
}
