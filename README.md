# Course Recommender for UMass Amherst

Describe what interests you and get matching courses from across the university, see your program's
requirements, and plan your semesters.

It covers 3,704 undergraduate courses in 99 subjects, and 138 majors, minors and associate programs, from the
2026-2027 Guide to Undergraduate Programs. It runs entirely in the browser: no server, API key or account.

## Features

- **Search by meaning.** "Hotels and restaurants" finds *Lodging Operations Management*. Separate interests with commas to mix them.
- **Reasons.** Each result says why it matched: a word in the title, a related word, or your program's requirements.
- **Program requirements.** The official text for each program, with every course code clickable to mark it taken.
- **Prerequisites.** Compared with the courses you've taken, where the source publishes them.
- **Semester planner.** Flags prerequisites taken out of order, courses planned for the wrong season, and semesters over 18 credits. Plans can be shared by link.
- **Filters** for subject, level, credits, semester and Gen Ed.

## Does the search work?

`npm run eval` runs 36 everyday queries (such as "disease outbreaks") and checks how many of the top results are relevant.

| Ranking | Precision@5 | Precision@10 | No relevant result in top 5 |
| --- | --- | --- | --- |
| Keyword count (version 1's fallback) | 22% | 15% | 24 of 36 |
| BM25 only | 80% | 67% | 2 of 36 |
| BM25 + word vectors | 90% | 81% | 0 of 36 |

Relevance is judged by hand-written patterns in `eval/queries.ts`. The same queries guided some tuning and there is
no held-out set, so treat these numbers as a comparison between methods rather than an accuracy guarantee.

## How it works

1. `pipeline/crawl.py` downloads the catalog, the CICS course pages and the registrar's Gen Ed list.
2. `pipeline/parse.py` turns about 90 differently formatted department pages into course records, and finds course codes in program requirements.
3. `pipeline/build.py` writes the data files and averages 100-dimensional word vectors into one vector per course, giving common words less weight.
4. In the browser, `src/lib/search.ts` combines BM25 keyword scores with the cosine similarity of those vectors.

I chose word vectors over a hosted embedding model because most departments publish only course titles, and small vectors
can run on the student's device for free. The tradeoff is that they know words, not sentences, so long or subtle queries do less well.

## Limits

- The guide has no descriptions or prerequisites for most departments. Descriptions cover 142 courses, mostly computing and Afro-American Studies. The app says so rather than implying there are none.
- "Usually fall" comes from the guide, not live schedules. The university's class search asks crawlers not to query it, so this project doesn't.
- This is not a degree audit. Check SPIRE and your advisor.

## Development

```bash
npm install
npm run dev
npm test
```

To refresh the data:

```bash
pip install -r pipeline/requirements.txt
npm pack wink-embeddings-sg-100d && tar xzf wink-embeddings-sg-100d-*.tgz
python pipeline/crawl.py
python pipeline/build.py package/wink-embeddings-sg-100d.json
```

Built with React, TypeScript, Vite and Python (NumPy). Word vectors are from
[wink-embeddings-sg-100d](https://github.com/winkjs/wink-embeddings-sg-100d) (MIT). Not affiliated with UMass Amherst.
