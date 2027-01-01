# Course Recommender for UMass Amherst

Pick your majors and minors, see everything they require in one place, and get a semester-by-semester plan
built around what interests you.

It covers 98 majors, 62 minors and 5 associate programs, and 3,941 undergraduate courses, from the
2026-2027 Guide to Undergraduate Programs. It runs entirely in the browser: no server, API key or account.

## Features

- **Semester board.** Drag courses between semesters, and click one for its details. While you drag, every semester shows whether the move breaks a prerequisite, a fall-only or spring-only course, or your credit limit. It works with a mouse, touch or the keyboard.
- **A recommended plan.** Fills each requirement, picks electives and Gen Eds that match your interests, prefers courses that count twice, and orders everything by prerequisites, season and level. Rebuilding keeps the courses you placed and avoids the ones you removed.
- **Search by meaning.** Press Cmd+K or Ctrl+K and describe an interest. Open a result to see its match score split into keyword and meaning parts, and which requirements it fills.
- **Course details.** A small graph of what a course needs and what it opens up, marked as taken, planned, unlocked or locked, with a list of the requirements it fills.
- **Combined requirements.** Add any mix of majors and minors, see what's taken, planned and left, and find courses for the gaps. Gen Eds are included.
- **Transcript upload.** Reads a SPIRE transcript PDF, works out which courses were passed, in progress or dropped, and lets the student check the list before adding it. The file is read in the browser and never uploaded.
- **Made for first-years.** Undecided students get a plan of Gen Eds and interests, College Writing always comes first, and every semester shows how much room is left for electives.
- **Undo.** Every change can be undone, and the browser's Back button works as expected.
- **All courses.** The whole catalog in one list, sorted by code, title, level, credits or season, with filters.
- **PDF export.** Downloads the plan semester by semester, with what each course counts for, what's still open and what to check.
- **Saved work.** Choices are remembered in the browser. They can also be saved as a backup, opened on another computer, or shared by link.
- **Private visit counts.** Vercel Web Analytics counts visits and a few steps, such as building a plan, without cookies. Programs, courses and searches are never sent.

## Does the search work?

`npm run eval` runs 36 everyday queries (such as "disease outbreaks") and checks how many of the top results are relevant.

| Ranking | Precision@5 | Precision@10 | No relevant result in top 5 |
| --- | --- | --- | --- |
| Keyword count (version 1's fallback) | 22% | 15% | 24 of 36 |
| BM25 only | 80% | 68% | 2 of 36 |
| BM25 + word vectors | 91% | 81% | 0 of 36 |

Relevance is judged by hand-written patterns in `eval/queries.ts`. The same queries guided some tuning and there is
no held-out set, so treat these numbers as a comparison between methods rather than an accuracy guarantee.

## How it works

1. `pipeline/crawl.py` downloads the catalog, the CICS course pages and the registrar's Gen Ed list.
2. `pipeline/parse.py` turns about 90 differently formatted department pages into course records.
3. `pipeline/requirements/` holds each program's requirements in a small text format, written by hand from the catalog. `pipeline/requirements.py` reads it and fails the build if a required course isn't on that program's official page, or if anything on UMass's official lists of majors and minors is missing.
4. `pipeline/build.py` writes the data files and averages 100-dimensional word vectors into one vector per course, giving common words less weight.
5. In the browser, `src/lib/search.ts` combines BM25 keyword scores with the cosine similarity of those vectors.
6. `src/lib/requirements.ts` assigns courses to requirements with augmenting paths, so a course moves to another requirement when that lets one more count.
7. `src/lib/planner.ts` fills the least flexible requirement first, brings prerequisites along, then schedules semester by semester, putting the longest prerequisite chains first.

I first tried parsing requirements automatically. Departments word them too differently ("three from the following", "9 credits
from among", tables), and mistakes there would mislead students, so I switched to a structured file with an automatic check.

I chose word vectors over a hosted embedding model because most departments publish only course titles, and small vectors
can run on the student's device for free. The tradeoff is that they know words, not sentences, so long or subtle queries do less well.

## Limits

- The check confirms that course codes are on the official page. It can't confirm that I read "choose two" correctly, so the app shows the official wording next to each program.
- A few programs are on UMass's list without published requirements (such as Linguistics and Chinese). They can be picked, and the app says what's missing.
- The transcript reader was tested on an invented sample and on pasted text. Real layouts can differ, which is why nothing is added until the student confirms it.
- Rules that a course list can't express, such as grade minimums and approved outside fields, appear as notes to check with an advisor.
- The order of common sequences such as calculus and chemistry is partly my own list, because most departments don't publish prerequisites.
- The guide has no descriptions or prerequisites for most departments. Descriptions cover 142 courses, mostly computing and Afro-American Studies. The app says so rather than implying there are none.
- "Usually fall" comes from the guide, not live schedules. The university's class search asks crawlers not to query it, so this project doesn't.
- This is not a degree audit. Check SPIRE and your advisor.

## Interface

`src/App.tsx` lays out two zones: degree progress on the left and the semester board beside it. Search floats over them, and everything
about a course beyond its code, title and credits is in a drawer that opens when you click it.
`src/lib/usePlanner.ts` holds the student's choices and everything worked out from them. The parts that decide things have no
React in them and are tested on their own: `previewMove` in `plan.ts` (what a move would break), `overlap.ts` (which
requirements a course fills) and `graph.ts` (the prerequisite graph).

Only about 80 courses, mostly computing, have prerequisites the app can check. For numbered sequences such as Calculus I and II it
warns about the usual order instead, and draws those links dashed.

## Development

```bash
npm install
npm run dev
npm test   # includes building a four-year plan for every program and concentration
```

To refresh the data:

```bash
pip install -r pipeline/requirements.txt
npm pack wink-embeddings-sg-100d && tar xzf wink-embeddings-sg-100d-*.tgz
python pipeline/crawl.py
python pipeline/build.py package/wink-embeddings-sg-100d.json
```

Built with React, TypeScript, Tailwind CSS, Framer Motion, dnd-kit, Lucide, jsPDF, Vite and Python (NumPy). Word vectors are from
[wink-embeddings-sg-100d](https://github.com/winkjs/wink-embeddings-sg-100d) (MIT). Not affiliated with UMass Amherst.
