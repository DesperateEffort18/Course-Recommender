import requests
from bs4 import BeautifulSoup, Tag
import json

URL = "https://content.cs.umass.edu/content/fall-2025-course-description"
OUTFILE = "courses.json"


def extract_block(h2: Tag):
    """
    Given an <h2> (course title: code + name), gather the closest following
    <h3> (instructor[s]) and <p> (description) that appear before the next <h2>.
    """
    title = h2.get_text(strip=True)
    instructor = None
    description = None

    node = h2.next_sibling
    while node:
        # If the next course starts, stop.
        if isinstance(node, Tag) and node.name == "h2":
            break
        if isinstance(node, Tag):
            if node.name == "h3" and instructor is None:
                instructor = node.get_text(strip=True)
            elif node.name == "p" and description is None:
                description = node.get_text(strip=True)
        node = node.next_sibling

    return {
        "title": title,               # (e.g.) COMPSCI 383: Artificial Intelligence
        "instructor": instructor or "N/A",
        "description": description or "N/A"
    }


def scrape():
    print(f"Fetching {URL} ...")
    r = requests.get(URL, timeout=30)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")

    # Find all course headers
    h2s = soup.find_all("h2")
    courses = []

    for h2 in h2s:
        # Filter out non-course h2s if any (sanity check: starts with a dept code)
        text = h2.get_text(strip=True)
        # Broad match: e.g., COMPSCI 187: Programming..., CICS 110: ...
        if ":" in text and any(text.startswith(prefix) for prefix in ("COMPSCI", "CICS", "INFO", "MATH", "E&C-ENG")):
            courses.append(extract_block(h2))

    # Fallback: if above filter yields nothing, just parse them all
    if not courses:
        for h2 in h2s:
            courses.append(extract_block(h2))

    with open(OUTFILE, "w", encoding="utf-8") as f:
        json.dump(courses, f, ensure_ascii=False, indent=2)

    print(f"✅ Scraped {len(courses)} courses -> {OUTFILE}")


if __name__ == "__main__":
    scrape()
