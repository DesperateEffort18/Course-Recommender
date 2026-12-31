"""Read requirements/*.txt and check every course code against its catalog page.

    python pipeline/requirements.py        lists codes that are not on the page
"""
import re
from pathlib import Path

from parse import NUM, Codes, load_subjects, manifest, page_blocks

HERE = Path(__file__).resolve().parent / "requirements"
CODE = r"[A-Z][A-Z&@-]+ \d[A-Z0-9]*"
ANY = re.compile(r"(\d+) any ([A-Z&/-]+) (\d{3})(\+|-\d{3})\s*(?::\s*(.+))?$")


class Page:
    """Course mentions on one catalog page, in reading order."""

    def __init__(self, name: str, codes: Codes, subject: str | None):
        self.blocks = page_blocks(name)
        self.codes, self.subject, self.start = codes, subject, 0
        self.text = " ".join(t for _, t in self.blocks)
        self.numbers = set(re.findall(NUM, self.text))

    def refs(self, text: str) -> list[str]:
        text = re.sub(r"[\[(]\s*pre-?req[^\])]*[\])]|\((?:was|formerly)[^)]*\)", " ", text, flags=re.I)
        text = re.sub(r"\b\d00(?=[ -]level| or (?:higher|above))", " ", text)
        text = re.sub(r"^\W*", "", text)
        found = [(a, c) for a, _, c in self.codes.spans(text)]
        if self.subject and (m := re.match(rf"({NUM})\b[*]*[.:]?\s+[A-Z(]", text)):
            found = [(0, f"{self.subject} {m[1]}")] + [f for f in found if f[0] >= m.end() - 1]
        return list(dict.fromkeys(c for _, c in found))

    def find(self, text: str) -> int:
        for i in range(self.start, len(self.blocks)):
            if text in self.blocks[i][1]:
                return i
        raise ValueError(f"'{text}' is not on the page")

    def under(self, text: str, until: str | None = None) -> list[list[str]]:
        """Course codes on each line after the line holding `text`."""
        at = self.find(text)
        heading, lead = self.blocks[at]
        rows = [] if heading or text.startswith("Concentration") else [[c] for c in self.refs(lead)]
        if len(rows) > 1:  # the line already holds its own list
            return rows
        joined = False
        for level, line in self.blocks[at + 1:]:
            if until and until in line:
                break
            codes = self.refs(line)
            if not until:
                if level:
                    break
                if not codes and not heading and rows and len(line) > 8 and not re.match(r"or\b|\*|\(|[A-Z]\w+(?: \w+){0,3}$", line, re.I):
                    break
            if codes:
                rows[-1:] = [rows[-1] + codes] if rows and (joined or re.match(r"or\b", line, re.I)) else rows[-1:] + [codes]
            joined = bool(re.search(r"\bor\s*$", line, re.I))
        return rows

    def lists(self, code: str) -> bool:
        subject, number = code.rsplit(" ", 1)
        if number not in self.numbers and number.rstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZ") not in self.numbers:
            return False
        return code in self.mentioned or subject == self.subject or subject in self.subjects

    def index(self) -> None:
        self.mentioned = {c for _, t in self.blocks for c in self.refs(t)}
        self.subjects = {c.rsplit(" ", 1)[0] for c in self.mentioned}


def subject_of(page: str) -> str | None:
    from parse import CHAPTER_SUBJECT
    for chapter in manifest():
        if any(href.startswith(page) for href, _ in chapter["pages"]):
            return CHAPTER_SUBJECT.get(chapter["name"])
    return None


def find_page(name: str) -> str:
    for chapter in manifest():
        if chapter["name"] == name:
            return next(h for h, t in chapter["pages"] if "The Major" in t).removesuffix(".html")
    raise ValueError(name)


def parse_line(line: str, page: Page, problems: list[str]) -> list[dict]:
    if line.startswith("note "):
        return [{"note": line[5:]}]
    if m := ANY.match(line):
        rule = {"label": m[5] or f"{m[2]} electives", "need": int(m[1]),
                "any": m[2].split("/"), "min": int(m[3])}
        if m[4] != "+":
            rule["max"] = int(m[4][1:])
        for s in rule["any"]:
            if s not in page.codes.subjects:
                problems.append(f"unknown subject {s}")
        return [rule]
    body, _, label = (line, "", "") if line.startswith(("each", "within")) or '"' in line and " : " not in line else line.partition(" : ")
    if m := re.match(r'each "([^"]+)"(?: until "([^"]+)")?$', line):
        return [{"need": 1, "of": row} for row in page.under(m[1], m[2])]
    if m := re.match(r'(\d+) of "([^"]+)"(?: until "([^"]+)")?$', body.strip()):
        return [{"label": label or m[2], "need": int(m[1]), "of": list(dict.fromkeys(c for r in page.under(m[2], m[3]) for c in r))}]
    if m := re.match(r"(one|\d+ of) (.+)$", body):
        codes = [c.strip() for c in re.split(r"[|,]", m[2])]
        rules = [{"label": label, "need": 1 if m[1] == "one" else int(m[1].split()[0]), "of": codes}]
    else:
        codes = [c.strip() for c in body.split(",")]
        rules = [{"need": 1, "of": [c]} for c in codes]
    for c in codes:
        if not re.fullmatch(CODE, c):
            problems.append(f"cannot read '{c}'")
        elif not page.lists(c):
            problems.append(f"{c} is not on the page")
    return rules


def schools() -> tuple[dict[str, tuple[str, list[str]]], dict[str, list[str]], dict[str, list[str]]]:
    """Major or associate name -> (school, search words), minor name -> search words, school -> search words."""
    placed, minors, words = {}, {}, {}
    split = lambda s: [w.strip() for w in s.split(", ") if w.strip()]
    for chunk in re.split(r"(?m)^== ", (HERE / "schools.txt").read_text("utf-8"))[1:]:
        head, *lines = chunk.strip().split("\n")
        school, _, common = head.partition(" |")
        words[school] = split(common)
        for line in filter(None, lines):
            name, _, own = line.partition(" |")
            if school == "Minors":
                minors[name] = split(own)
            else:
                kind = "Associate" if school.startswith("Associate") else "Major"
                placed[f"{name} {kind}"] = (school, split(own))
    del words["Minors"]
    return placed, minors, words


def same(name: str) -> str:
    return re.sub(r"[^a-z]+", " ", name.lower().replace("&", "and").replace("\u2019", "'")).strip()


def official(chapter: str) -> list[str]:
    """Program names on one of UMass's own lists, without the advising tracks."""
    lines = [t for _, t in page_blocks(chapter + ".html")]
    joined = "\n".join(lines).replace("\n(", " (")
    return [n for n in joined.split("\n") if n and "(Advising)" not in n]


def missing_from_list(programs: list[dict]) -> list[str]:
    """Names on the official lists that no program answers to."""
    problems = []
    for chapter, kinds in (("Chapter6803", {"Major", "Associate"}), ("Chapter6805", {"Minor"})):
        known = {same(n) for p in programs if p["kind"] in kinds for n in [p["name"], *p["terms"]]}
        for name in official(chapter):
            bare = re.sub(r"\s*\((?:Associate|Bachelor|UWW).*$", "", name)
            if len(name) < 90 and same(bare) not in known and same(name) not in known:
                problems.append(f"'{name}' is on the official list ({chapter}) but not here")
    return problems


def add_schools(programs: list[dict]) -> list[str]:
    placed, minors, words = schools()
    problems = []
    for p in programs:
        key = f"{p['name']} {p['kind']}"
        if p["kind"] == "Minor":
            p["terms"] = minors.get(p["name"]) or placed.get(f"{p['name']} Major", ("", []))[1]
        elif key in placed:
            p["school"], own = placed[key]
            p["terms"] = own + words[p["school"]]
        else:
            problems.append(f"{key} has no school in schools.txt")
            p["terms"] = []
    unknown = placed.keys() - {f"{p['name']} {p['kind']}" for p in programs}
    return problems + [f"{key} is in schools.txt but has no requirements" for key in sorted(unknown)]


def load() -> tuple[list[dict], list[str]]:
    codes = Codes(load_subjects())
    blocks, problems = [], []
    for path in (HERE / "majors.txt", HERE / "minors.txt"):
        for chunk in re.split(r"(?m)^== ", path.read_text())[1:]:
            head, *lines = chunk.strip().split("\n")
            name, kind, where = [x.strip() for x in head.split("|")]
            where = find_page(where[1:]) if where.startswith("*") else where
            page = Page(where + ".html", codes, subject_of(where))
            page.index()
            entry = {"name": name, "kind": kind, "page": where, "options": [], "sections": []}
            for line in filter(None, map(str.strip, lines)):
                errors: list[str] = []
                try:
                    if line.startswith("? "):
                        entry["options"] = [o.strip() for o in line[2:].split("|")]
                    elif line.startswith("# "):
                        title, _, only = line[2:].partition(" @")
                        section = {"title": title, "rules": []}
                        if only:
                            section["only"] = [int(x) - 1 for x in only.split(",")]
                        entry["sections"].append(section)
                    elif line.startswith("use "):
                        entry["sections"].append({"use": line[4:]})
                    elif line.startswith("within "):
                        page.start = 0
                        page.start = page.find(line[8:-1])
                    else:
                        section["rules"] += parse_line(line, page, errors)
                except ValueError as e:
                    errors.append(str(e))
                problems += [f"{name} {kind}: {e}" for e in errors]
            blocks.append(entry)
    shared = {b["name"]: b["sections"] for b in blocks if b["kind"] == "Shared"}
    programs = []
    for b in blocks:
        if b["kind"] == "Shared":
            continue
        sections = []
        for s in b["sections"]:
            sections += shared[s["use"]] if "use" in s else [s]
        b["sections"] = sections
        for s in sections:
            for r in s["rules"]:
                if "of" in r and r["need"] > len(r["of"]):
                    problems.append(f"{b['name']} {b['kind']}: '{r.get('label')}' needs {r['need']} of {len(r['of'])}")
        programs.append(b)
    problems += add_schools(programs)
    problems += missing_from_list(programs)
    return programs, problems


if __name__ == "__main__":
    programs, problems = load()
    print("\n".join(problems))
    print(f"{len(programs)} programs, {len(problems)} problems")
