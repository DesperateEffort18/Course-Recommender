"""Download the UMass Amherst Guide to Undergraduate Programs into a local cache.

The live class search on www.umass.edu is off limits to crawlers (robots.txt
disallows URLs with query strings), so this project does not query it.
"""
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

EDITION = "2026-2027"
BASE = f"https://catalog.umass.edu/undergradguide/{EDITION}/"
CICS_URL = "https://content.cs.umass.edu/content/{term}-course-description"
CICS_TERMS = ["spring-2025", "fall-2025", "spring-2026", "fall-2026", "spring-2027"]
EXTRA_PAGES = ["Page26700.html", "Page26875.html", "Page26861.html", "Page26866.html", "Page26871.html", "Page26873.html",
    # The official lists of majors and minors, and a page only they link to.
    "Chapter6803.html", "Chapter6805.html", "Page26524.html"]
CACHE = Path(__file__).parent / ".cache"
LINK = re.compile(r'<a [^>]*href="((?:Chapter|Page)\d+\.html)"([^>]*)>(.*?)</a>', re.S)

session = requests.Session()
session.headers["User-Agent"] = "course-recommender (student project)"


def fetch(name: str, url: str, optional: bool = False) -> str | None:
    path = CACHE / name
    if path.exists():
        return path.read_text("utf-8")
    for attempt in range(4):
        try:
            r = session.get(url, timeout=30)
            if r.status_code == 404 and optional:
                return None
            r.raise_for_status()
            text = r.content.decode("utf-8", "replace")
            path.write_text(text, "utf-8")
            time.sleep(0.1)
            return text
        except requests.RequestException:
            if attempt == 3:
                if optional:
                    return None
                raise
            time.sleep(2**attempt)


def links(html: str) -> list[tuple[str, str]]:
    """Catalog links on a page, without the site-wide navigation."""
    out, seen = [], set()
    for href, attrs, label in LINK.findall(html):
        if "globalnav" in attrs or href in seen:
            continue
        seen.add(href)
        out.append((href, re.sub(r"<[^>]+>|\s+", " ", label).strip()))
    return out


def main() -> None:
    CACHE.mkdir(exist_ok=True)
    root = fetch("default.html", BASE + "default.html")
    index = next(h for h, t in links(root) if "Academic Departments" in t)
    departments = [(h, t) for h, t in links(fetch(index, BASE + index)) if h != index]

    # Combined departments (e.g. Mathematics and Statistics) nest further chapters.
    top = {index} | {h for h, _ in departments}
    manifest, queue = [], [(h, t, None) for h, t in departments]
    with ThreadPoolExecutor(4) as pool:
        while queue:
            chapters = list(pool.map(lambda d: fetch(d[0], BASE + d[0]), queue))
            nested = []
            for (href, name, parent), html in zip(queue, chapters):
                own = links(html)
                manifest.append({
                    "name": name, "parent": parent, "chapter": href,
                    "pages": [(h, t) for h, t in own if h.startswith("Page")],
                })
                for h, t in own:
                    if h.startswith("Chapter") and h not in top:
                        top.add(h)
                        nested.append((h, t, name))
            queue = nested
        pages = dict.fromkeys(h for d in manifest for h, _ in d["pages"])
        list(pool.map(lambda h: fetch(h, BASE + h), pages))

    # The shared Isenberg core, and minors that sit outside a department chapter.
    for name in EXTRA_PAGES:
        fetch(name, BASE + name)

    # Neither of these uses a query string, so both are open to crawlers.
    fetch("subjects.html", "https://www.umass.edu/courses/")
    fetch("gen-ed.html", "https://www.umass.edu/registrar/gen-ed-list")

    for term in CICS_TERMS:
        found = fetch(f"cics-{term}.html", CICS_URL.format(term=term), optional=True)
        print(f"CICS {term}: {'ok' if found else 'not published'}")

    (CACHE / "manifest.json").write_text(json.dumps(manifest, indent=1), "utf-8")
    print(f"{len(manifest)} departments, {len(pages)} pages cached")


if __name__ == "__main__":
    sys.exit(main())
