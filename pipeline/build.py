"""Build the data files the website loads: courses, programs and search vectors.

Usage: python pipeline/crawl.py && python pipeline/build.py path/to/wink-embeddings-sg-100d.json
"""
import base64
import json
import math
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

import numpy as np

from crawl import BASE, CICS_TERMS, EDITION
from parse import (
    CHAPTER_SUBJECT, GEN_ED, NUM, Codes, load_subjects, manifest, page_lines,
    parse_cics, parse_course_page, parse_gen_ed_list, prereq_groups,
)

OUT = Path(__file__).parent.parent / "public" / "data"
VOCAB_SIZE = 20_000
STOP = set("""a an and any are as at be by for from has have how i ii iii iv in into is it its of on or other our
    that the their this through to topics using via what which who will with your introduction intro introductory
    advanced intermediate elementary course courses class study studies special seminar honors credit credits
    prerequisite grade better topic student students c""".split())


def tokens(text: str) -> list[str]:
    words = re.findall(r"[a-z][a-z0-9+#]*(?:'[a-z]+)?", text.lower().replace("\u2019", "'"))
    words = [w[:-2] if w.endswith("'s") else w for w in words]
    return [w for w in words if w not in STOP and len(w) > 1]


def pretty_term(slug: str) -> str:
    season, year = slug.split("-")
    return f"{season.title()} {year}"


def build_courses(codes: Codes) -> dict[str, dict]:
    courses: dict[str, dict] = {}
    for chapter in manifest():
        for href, title in chapter["pages"]:
            if "ourses" not in title:
                continue
            for c in parse_course_page(href, CHAPTER_SUBJECT.get(chapter["name"]), codes):
                seen = courses.setdefault(c["code"], {**c, "url": BASE + href, "offered": []})
                seen["genEd"] = list(dict.fromkeys(seen["genEd"] + c["genEd"]))
                seen["terms"] = seen["terms"] or c["terms"]
    for term in CICS_TERMS:  # oldest first, so the newest description wins
        for c in parse_cics(term, codes):
            old = courses.get(c["code"], {"terms": [], "offered": [], "genEd": [], "credits": [3.0, 3.0]})
            courses[c["code"]] = {
                **old, "code": c["code"], "subject": c["subject"], "number": c["number"], "title": c["title"],
                "credits": c["credits"] or old["credits"], "description": c["description"],
                "genEd": list(dict.fromkeys(old["genEd"] + c["genEd"])), "prereq": c["prereq"],
                "instructor": c["instructor"], "offered": [*old["offered"], pretty_term(term)],
                "url": f"https://content.cs.umass.edu/content/{term}-course-description",
            }
    for term, code, title, gen_ed in parse_gen_ed_list(codes):
        subject, number = code.rsplit(" ", 1)
        c = courses.setdefault(code, {
            "code": code, "subject": subject, "number": number, "title": title, "credits": [4.0, 4.0],
            "genEd": [], "terms": [], "offered": [], "url": "https://www.umass.edu/registrar/gen-ed-list"})
        c["genEd"] = list(dict.fromkeys(c["genEd"] + gen_ed))
        if term not in c["offered"]:
            c["offered"].append(term)
    return courses


def linked_line(text: str, subject: str | None, codes: Codes, known: dict) -> dict:
    refs = [s for s in codes.spans(text) if s[2] in known]
    if not refs and subject:  # '240 Statistics in Psychology' on the Psychology page
        m = re.match(rf"({NUM})\b[.:]?\s+[A-Z]", text)
        if m and f"{subject} {m[1]}" in known:
            refs = [(0, m.end(1), f"{subject} {m[1]}")]
    return {"t": text, **({"c": refs} if refs else {})}


def build_programs(codes: Codes, courses: dict) -> list[dict]:
    programs = []
    for chapter in manifest():
        subject = CHAPTER_SUBJECT.get(chapter["name"])
        if "Advising" in chapter["name"]:  # pre-med, pre-law and pre-vet are not majors
            continue
        for href, title in chapter["pages"]:
            if re.search(r"\bMinors?\b", title):
                kind = "Minor"
            elif re.search(r"\bMajors?\b|Bachelor of Science|Associate of Science", title) and "Admission" not in title:
                kind = "Associate" if "Associate" in title else "Major"
            else:
                continue
            lines = []
            for raw in page_lines(href):
                heading = raw.startswith("## ")
                line = linked_line(raw[3:] if heading else raw, None if heading else subject, codes, courses)
                lines.append({**line, **({"h": 1} if heading else {})})
            if sum(len(x["t"]) for x in lines) < 150:
                continue
            name = re.sub(r"\s*\(Associate's Degree\)", "", chapter["name"])
            programs.append({
                "id": href.removesuffix(".html"), "name": name, "kind": kind, "subject": subject,
                "url": BASE + href, "lines": lines,
                "courses": list(dict.fromkeys(r[2] for x in lines for r in x.get("c", []))),
            })
    return sorted(programs, key=lambda p: (p["name"], p["kind"]))


def build_vectors(courses: list[dict], subjects: dict, source: Path) -> dict:
    """Average word vectors into course vectors, down-weighting common words."""
    raw = json.loads(source.read_text("utf-8"))
    dims, vectors, ranked = raw["dimensions"], raw["vectors"], raw["words"]
    rank = {w: i for i, w in enumerate(ranked)}

    docs = []
    for c in courses:
        weights = Counter()
        for w in tokens(c["title"]):
            weights[w] += 3
        for w in tokens(subjects[c["subject"]]):
            weights[w] += 1
        for w in tokens(c.get("description", "")):
            weights[w] += 0.5
        docs.append(weights)
    used = {w for d in docs for w in d if w in rank}
    common = [w for w in ranked if re.fullmatch(r"[a-z]{2,}", w) and w not in STOP][:VOCAB_SIZE]
    vocab = sorted(used | set(common), key=rank.get)
    index = {w: i for i, w in enumerate(vocab)}

    matrix = np.array([vectors[w][:dims] for w in vocab], dtype=np.float32)
    matrix /= np.linalg.norm(matrix, axis=1, keepdims=True)
    # Remove the directions every word shares; they make all texts look alike.
    matrix -= matrix.mean(axis=0)
    _, _, components = np.linalg.svd(matrix, full_matrices=False)
    matrix -= matrix @ components[:2].T @ components[:2]
    # Smooth inverse frequency, using rank as a stand-in for frequency (Zipf).
    weight = np.array([min(1.0, 0.25 + math.log1p(rank[w]) / 12) for w in vocab], dtype=np.float32)
    matrix /= np.linalg.norm(matrix, axis=1, keepdims=True)
    matrix *= weight[:, None]

    course_vectors = np.zeros((len(docs), dims), dtype=np.float32)
    for i, doc in enumerate(docs):
        for w, n in doc.items():
            if w in index:
                course_vectors[i] += n * matrix[index[w]]
    norms = np.linalg.norm(course_vectors, axis=1, keepdims=True)
    course_vectors /= np.where(norms == 0, 1, norms)

    pack = lambda m, scale: base64.b64encode(np.clip(np.rint(m * scale), -127, 127).astype(np.int8).tobytes()).decode()
    return {"dims": dims, "words": vocab, "wordVectors": pack(matrix, 127), "courseVectors": pack(course_vectors, 127)}


def main() -> None:
    subjects = load_subjects()
    codes = Codes(subjects)
    found = build_courses(codes)
    courses = sorted(found.values(), key=lambda c: (c["subject"], c["number"]))
    programs = build_programs(codes, found)

    records = []
    for c in courses:
        lo, hi = c["credits"]
        record = {
            "code": c["code"], "title": c["title"], "credits": [lo, hi], "genEd": c["genEd"],
            "terms": c["terms"], "offered": c["offered"], "url": c["url"],
            "description": c.get("description", ""), "instructor": c.get("instructor", ""),
            "prereq": c.get("prereq", ""), "prereqGroups": prereq_groups(c.get("prereq", ""), codes),
        }
        records.append({k: v for k, v in record.items() if v})
    used = {c["subject"] for c in courses}
    data = {
        "edition": EDITION, "built": date.today().isoformat(), "genEd": GEN_ED,
        "subjects": {k: v for k, v in subjects.items() if k in used}, "courses": records,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    write = lambda name, value: (OUT / name).write_text(
        json.dumps(value, ensure_ascii=False, separators=(",", ":")), "utf-8")
    write("courses.json", data)
    write("programs.json", programs)
    write("vectors.json", build_vectors(courses, subjects, Path(sys.argv[1])))
    kinds = Counter(p["kind"] for p in programs)
    print(f"{len(records)} courses in {len(used)} subjects; {dict(kinds)}; "
          f"{sum('description' in r for r in records)} with descriptions, "
          f"{sum('prereqGroups' in r for r in records)} with checkable prerequisites")


if __name__ == "__main__":
    main()
