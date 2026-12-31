"""Turn cached catalog pages into course, prerequisite and major records."""
import html
import json
import re
from pathlib import Path

CACHE = Path(__file__).parent / ".cache"

# Catalog chapter -> subject code used by SPIRE, for pages that list bare numbers.
CHAPTER_SUBJECT = {
    "Accounting": "ACCOUNTG", "Aerospace Studies": "AEROSPAC", "Afro-American Studies": "AFROAM",
    "Anthropology": "ANTHRO", "Architecture": "ARCH", "Art": "ART", "Astronomy": "ASTRON",
    "Bachelor's Degree with Individual Concentration": "BDIC",
    "Biochemistry and Molecular Biology": "BIOCHEM", "Biology": "BIOLOGY",
    "Biomedical Engineering": "BMED-ENG", "Chemical and Biomolecular Engineering": "CHEM-ENG",
    "Chemistry": "CHEM", "Civil and Environmental Engineering": "CE-ENGIN", "Classics": "CLASSICS",
    "Communication": "COMM", "Computer Science": "COMPSCI", "Economics": "ECON", "Education": "EDUC",
    "Electrical and Computer Engineering": "E&C-ENG", "English": "ENGLISH",
    "English as a Second Language": "ESL", "Environmental Science": "ENVIRSCI",
    "Film Studies": "FILM-ST", "Finance": "FINANCE", "Food Science": "FOOD-SCI", "History": "HISTORY",
    "History of Art and Architecture": "ART-HIST", "Hospitality and Tourism Management": "HT-MGT",
    "Informatics": "INFO", "Journalism": "JOURNAL", "Kinesiology": "KIN", "Legal Studies": "LEGAL",
    "Linguistics": "LINGUIST", "Management": "MANAGMNT", "Marketing": "MARKETNG",
    "Mechanical and Industrial Engineering": "M&I-ENG", "Microbiology": "MICROBIO",
    "Military Leadership": "MILITARY", "Nursing": "NURSING", "Nutrition": "NUTRITN",
    "Operations and Information Management": "OIM", "Philosophy": "PHIL", "Physics": "PHYSICS",
    "Political Science": "POLISCI", "Public Health Sciences": "PUBHLTH", "Public Policy": "PUBPOL",
    "Russian, Eurasian and Polish Studies": "RUSSIAN", "Sociology": "SOCIOL",
    "Speech, Language and Hearing Sciences": "SLHS", "Sport Management": "SPORTMGT",
    "Stockbridge School of Agriculture": "STOCKSCH", "Theater": "THEATER",
    "University Without Walls Interdisciplinary Studies": "UWW",
    "Veterinary and Animal Sciences": "ANIMLSCI", "Women, Gender, Sexuality Studies": "WGSS",
    "Writing Program": "ENGLWRIT", "Geology": "GEOLOGY", "Geography": "GEOGRAPH",
    "Building And Construction Technology": "BCT", "Natural Resources Conservation": "NRC",
    "Judaic Studies": "JUDAIC", "Middle Eastern Studies": "MIDEAST",
    "Landscape Architecture": "LANDARCH", "Sustainable Community Development": "SUSTCOMM",
    "Comparative Literature": "COMP-LIT", "German and Scandinavian Studies": "GERMAN",
    "Mathematics": "MATH", "Statistics and Data Science": "STATISTC", "Music": "MUSIC",
    "Dance": "DANCE", "Psychology": "PSYCH", "Labor Studies": "LABOR", "Chinese": "CHINESE",
    "Japanese": "JAPANESE", "French and Francophone Studies": "FRENCHST",
    "Italian Studies": "ITALIAN", "Spanish": "SPANISH", "Portuguese": "PORTUG",
    "Catalan": "CATALAN", "Environmental & Natural Resource Economics": "RES-ECON",
    "Managerial Economics": "RES-ECON",
}
# Section headings that switch the subject part-way down a page.
HEADING_SUBJECT = {
    "College of Information and Computer Sciences (CICS)": "CICS", "Computer Science (COMPSCI)": "COMPSCI",
    "Informatics (INFO)": "INFO", "Classics": "CLASSICS", "Classical (Ancient) Greek": "GREEK",
    "Classical and Medieval Latin": "LATIN", "Biology Courses:": "BIOLOGY", "Psychology Courses:": "PSYCH",
}
# Names departments use in prose for a subject code.
ALIASES = {
    "GEOL": "GEOLOGY", "GEOG": "GEOGRAPH", "GEOGRAPHY": "GEOGRAPH", "GEOSCI": "GEO-SCI",
    "STAT": "STATISTC", "STATS": "STATISTC", "STATISTICS": "STATISTC", "CMPSCI": "COMPSCI", "CS": "COMPSCI",
    "BIO": "BIOLOGY", "BIOL": "BIOLOGY", "PSYC": "PSYCH", "PSYCHOLOGY": "PSYCH", "CHEMISTRY": "CHEM",
    "MATHEMATICS": "MATH", "ECONOMICS": "ECON", "RESECON": "RES-ECON", "ACCT": "ACCOUNTG",
    "ACCOUNTING": "ACCOUNTG", "ECE": "E&C-ENG", "MIE": "M&I-ENG", "MI-ENG": "M&I-ENG", "MGT": "MANAGMNT",
    "MANAGEMENT": "MANAGMNT", "MARKETING": "MARKETNG", "SOCIOLOGY": "SOCIOL", "PHILOSOPHY": "PHIL",
    "ANTHROPOLOGY": "ANTHRO", "ARTHIST": "ART-HIST", "ARTHISTORY": "ART-HIST", "FRENCH": "FRENCHST",
    "PORTUGUESE": "PORTUG", "NUTR": "NUTRITN", "NUTRITION": "NUTRITN", "KINESIOLOGY": "KIN",
    "PUBHEALTH": "PUBHLTH", "ENGLWRT": "ENGLWRIT", "PHYS": "PHYSICS", "MICROBIOLOGY": "MICROBIO",
    "ITAL": "ITALIAN", "LING": "LINGUIST", "COMPLIT": "COMP-LIT", "FILMST": "FILM-ST",
    "JOURNALISM": "JOURNAL", "ENVIRSC": "ENVIRSCI", "LANDSCAPE": "LANDARCH", "BIOCHEMISTRY": "BIOCHEM",
    "SOC": "SOCIOL", "ENGWRIT": "ENGLWRIT", "ENVISCI": "ENVIRSCI", "NUTRI": "NUTRITN", "GEOSCIENCES": "GEO-SCI",
    "ACCOUNTNG": "ACCOUNTG", "ACCTG": "ACCOUNTG", "ACCNT": "ACCOUNTG", "ENVSCI": "ENVIRSCI", "MKTG": "MARKETNG",
    "SPAN": "SPANISH", "BME": "BMED-ENG", "TH": "THEATER", "SCHMGT": "SCH-MGMT", "ASIANSTUDIES": "ASIAN-ST", "SRVCLRING": "SRVCLRNG", "HUMDEV": "HUMANDEV", "PORT": "PORTUG", "FRST": "FRENCHST",
}
GEN_ED = {
    "CW": "College Writing", "R1": "Basic Math Skills", "R2": "Analytic Reasoning",
    "AL": "Literature", "AT": "Arts", "HS": "Historical Studies", "SB": "Social & Behavioral",
    "I": "Interdisciplinary", "SI": "Science Interdisciplinary", "BS": "Biological Science",
    "PS": "Physical Science", "DU": "Diversity: United States", "DG": "Diversity: Global",
    "IE": "Integrative Experience", "JYW": "Junior Year Writing",
}
# Older letters some departments still print.
OLD_GEN_ED = {"G": "DG", "U": "DU"}
NOTE = re.compile(
    r"\((?:[^()]*\b(?:not offered|online|alt(?:ernate)? years?|every other year|year long|honors|variable|minimum|IE|Capstone|JW|Community Scholar Program|"
    r"formerly|now listed|cross-listed|recommended|required of|add'l credit|members only|only|2 sem|1st sem|2nd sem|"
    r"both sem|1st &|University\+|can be taken|taught in|varies|elective|occasional|odd-numbered|even years|1rst sem|MUSIC-ED|Gen\.? ?Ed|Integrative Experience|Junior Writing Course|Fall Semester|Spring Semester|Winter Semester|Junior Year Writing|First year seminar|for Juniors|Undergraduate/Graduate)\b[^()]*|1st &|3/)(?:\)|$)", re.I)
NUM = r"\d{3}(?:[A-Z]{1,4}\d?)?"
_ge = r"(?:CW|R1|R2|AL|AT|HS|SB|SI|BS|PS|DU|DG|IE|JYW|I|G|U)"
GEN_ED_GROUP = re.compile(
    rf"(?:\(|,(?=[^()]*\)))\s*(?:Gen\.? ?Ed\.?\s*:?\s*)?({_ge}(?:[\s,;/&]*{_ge})*)[\s,;:.\u2013\u2014-]*(?:\)|$)")
CREDITS = re.compile(
    r"[(\u2014\u2013-]?\s*(\d(?:\.\d)?|1\d)(?:\s*(?:-|\u2013|to|or)\s*(\d+))?\s*-?\s*(?:crf?|credits?|Credits?)\b\.?\s*(?:each)?\s*\)?", re.I)
SEMESTER = re.compile(
    r"\(?\b(1st sem(?:ester)?|2nd sem(?:ester)?|both sem(?:esters)?|fall sem|spr(?:ing)? sem|sum(?:mer)? sem|"
    r"(?:fall|spring|summer|winter)(?:(?:\s*[,/&]\s*|\s+and\s+)(?:fall|spring|summer|winter))*(?: only)?)\b\.?\s*\)", re.I)


def clean(fragment: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", "", fragment))
    return re.sub(r"\s+", " ", text.replace("\u200b", "")).strip()


def page_blocks(name: str) -> list[tuple[int, str]]:
    """(heading level or 0, text) for each block of a cached catalog page."""
    text = (CACHE / name).read_text("utf-8")
    text = text[text.find('class="printcontent"'):].split(">", 1)[1]
    text = re.split(r"©|<footer|initializeStaticPage", text)[0]
    text = re.sub(r"(?s)<h1[^>]*>.*?</h1>", "", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"<h([2-6])[^>]*>(.*?)</h\1>", r"\n#\1 \2\n", text)
    text = re.sub(r"<(?:br|/p|/?li|/?ul|/?ol|/tr|/div)\b[^>]*>", "\n", text)
    text = re.sub(r"(\d{3})(?=[A-Z][a-z])", r"\1 ", text)  # 'LINGUIST 201How Language Works'
    blocks = []
    for line in text.split("\n"):
        m = re.match(r"\s*#([2-6]) (.*)", line)
        body = clean(m[2] if m else line)
        if body:
            blocks.append((int(m[1]) if m else 0, body))
    return blocks


def page_lines(name: str) -> list[str]:
    """Readable lines of a cached catalog page. Headings start with '## '."""
    return [f"## {text}" if level else text for level, text in page_blocks(name)]


def load_subjects() -> dict[str, str]:
    text = (CACHE / "subjects.html").read_text("utf-8")
    pairs = re.findall(r'name="subjects\[\]"\s+value="([^"]+)"/>([^<]*)', text)
    names = {html.unescape(c): html.unescape(n) for c, n in pairs}
    names.update({"CICS": "Information & Computer Sciences", "PSYCH": "Psychological & Brain Sciences"})
    return names


class Codes:
    """Finds and normalises course codes such as 'Res-Econ 212' or 'MATH 131 and 132'."""

    def __init__(self, subjects: dict[str, str]):
        self.subjects = subjects
        spellings = sorted({*subjects, *ALIASES}, key=len, reverse=True)
        self.subject = "(?:" + "|".join(re.escape(s).replace(r"\-", "[- ]?") for s in spellings) + ")"
        sep = r"(?:\s*(?:,\s*(?:and|or)|,|/|&|\+|and|or)\s*)"
        self.run = re.compile(
            rf"(?<![A-Za-z&-])({self.subject})\s*:?\s*({NUM}\b(?:{sep}{NUM}\b)*)", re.I)
        self.lookup = {re.sub(r"[- ]", "", s).upper(): s for s in subjects}

    def norm(self, subject: str) -> str:
        key = re.sub(r"[- ]", "", subject).upper()
        return self.lookup.get(key) or ALIASES.get(key) or self.lookup.get(ALIASES.get(key, ""), key)

    def spans(self, text: str) -> list[tuple[int, int, str]]:
        """(start, end, code) for every code, covering lists like 'MATH 131 and 132'."""
        out = []
        for m in self.run.finditer(text):
            # Prose such as 'and history 100' is fine, but 'or art 200 hours' is not a code.
            subject = self.norm(m[1])
            if subject not in self.subjects:
                continue
            for i, n in enumerate(re.finditer(rf"{NUM}\b", m[2])):
                start = m.start() if i == 0 else m.start(2) + n.start()
                out.append((start, m.start(2) + n.end(), f"{subject} {n[0].upper()}"))
        return out


def split_gen_ed(text: str) -> list[str]:
    return list(dict.fromkeys(OLD_GEN_ED.get(g, g) for g in re.findall(_ge, text)))


def semesters(text: str) -> list[str]:
    t = text.lower()
    if "both" in t:
        return ["Fall", "Spring"]
    found = []
    if "1st" in t or "fall" in t:
        found.append("Fall")
    if "2nd" in t or "spr" in t:
        found.append("Spring")
    if "sum" in t:
        found.append("Summer")
    if "winter" in t:
        found.append("Winter")
    return found


def parse_title(rest: str, default: tuple[float, float]) -> dict | None:
    """Split 'Intro to X (SB DU) (1st sem) 4 cr' into its parts."""
    gen_ed, terms, credits, prereq = [], [], None, ""
    if m := re.search(r"\(Prerequisites?:\s*([^)]+)\)", rest):
        prereq, rest = m[1].strip(), rest[: m.start()] + rest[m.end():]
    rest = re.sub(r"^\s*\(([^()]+)\)\s*$", r"\1", rest)
    for m in GEN_ED_GROUP.finditer(rest):
        gen_ed += split_gen_ed(m[1])
    rest = GEN_ED_GROUP.sub(" ", rest)
    # '(2nd sem, winter and summer)' and '(both sem and summer)' name more than the regular semesters.
    rest = re.sub(r"\b(1st|2nd|both) sem(?:esters?)?(?:,\s*|\s+and\s+)(?=winter|summer)",
                  lambda m: {"1st": "fall, ", "2nd": "spring, ", "both": "fall, spring, "}[m[1].lower()], rest, flags=re.I)
    for m in SEMESTER.finditer(rest):
        terms += semesters(m[1])
    rest = SEMESTER.sub(" ", rest)
    if m := CREDITS.search(rest):
        lo = float(m[1])
        credits = (lo, float(m[2]) if m[2] else lo)
        rest = rest[: m.start()] + " " + rest[m.end():]
    elif m := re.search(r"\((\d)\)\s*$", rest):  # Nursing writes '(4)' for 4 credits
        credits, rest = (float(m[1]), float(m[1])), rest[: m.start()]
    # Credits or semesters inside the same parentheses hide the gen ed letters.
    for m in GEN_ED_GROUP.finditer(rest):
        gen_ed += split_gen_ed(m[1])
    rest = GEN_ED_GROUP.sub(" ", rest)
    rest = NOTE.sub(" ", rest)
    title = re.sub(r"\(\s*\)|\*+|\([^)]*$", " ", rest)
    title = re.sub(r"\s+", " ", title).strip(" .:;,-\u2013\u2014")
    title = re.sub(r"\s+([,.:;)])", r"\1", title)
    title = title[:1].upper() + title[1:]
    if len(re.sub(r"[^A-Za-z]", "", title)) < 3 or len(title) > 160:
        return None
    lo, hi = credits or default
    return {
        "title": title, "credits": [lo, hi],
        "genEd": list(dict.fromkeys(gen_ed)), "terms": list(dict.fromkeys(terms)), "prereq": prereq,
    }


def default_credits(lines: list[str]) -> tuple[float, float]:
    words = {"three": "3", "four": "4"}
    for line in lines[:6]:
        m = re.search(r"(\d|three|four)(?:\s*or\s*(\d))?\s+credits?", line, re.I)
        if m and re.search(r"(courses|classes)", line, re.I) and "more than" not in line:
            lo = float(words.get(m[1].lower(), m[1]))
            return lo, float(m[2]) if m[2] else lo
    return 3.0, 3.0


def parse_course_page(name: str, subject: str | None, codes: Codes) -> list[dict]:
    lines, out = page_lines(name), []
    default = default_credits(lines)
    bare = re.compile(rf"^>?\s*({NUM}(?:\s*[,/&]\s*{NUM})*)\s*[.:\u2013\u2014-]?\s+(.+)$")
    lead = re.compile(rf"^({codes.subject})\s*({NUM}(?:\s*[,/&]\s*{NUM})*)\s*[.:\u2013\u2014-]?\s+(.+)$", re.I)
    last = None
    for line in lines:
        if line.startswith("## "):
            subject = HEADING_SUBJECT.get(line[3:], subject)
            last = None
            continue
        # Cross-listed entries ('FILM-ST 170/COMP-LIT 170: ...') keep the first code.
        line_ = re.sub(rf"^({codes.subject}\s*{NUM})(?:\s*/\s*{codes.subject}\s*{NUM})+", r"\1", line, flags=re.I)
        m = lead.match(line_)
        if m:
            subj, numbers, rest = codes.norm(m[1]), m[2], m[3]
        elif (m := bare.match(line_)) and subject:
            subj, numbers, rest = subject, m[1], m[2]
        else:
            # A paragraph under a course is its description.
            if last and len(line) > 60 and not line.startswith(("(", "--")):
                for c in last:
                    c["description"] = (c.get("description", "") + " " + line).strip()
            continue
        info = parse_title(rest, default)
        last = None
        if not info or subj not in codes.subjects:
            continue
        last = []
        for n in re.findall(NUM, numbers):
            if int(n[:3]) < 600:
                last.append({"code": f"{subj} {n}", "subject": subj, "number": n, **info})
        out += last
    return out


def parse_cics(term: str, codes: Codes) -> list[dict]:
    """CICS publishes full descriptions, instructors and prerequisites per term."""
    path = CACHE / f"cics-{term}.html"
    if not path.exists():
        return []
    text, out = path.read_text("utf-8"), []
    for block in re.split(r"<h2[^>]*>", text)[1:]:
        head, _, body = block.partition("</h2>")
        m = re.match(rf"([A-Z&-]+) ({NUM}): (.+)", clean(head))
        if not m or codes.norm(m[1]) not in codes.subjects or int(m[2][:3]) >= 600:
            continue
        instructor = re.search(r"(?s)<h3[^>]*>\s*Instructor\(s\):(.*?)</h3>", body)
        paragraphs = [clean(p) for p in re.findall(r"(?s)<p[^>]*>(.*?)</p>", body)]
        text_ = " ".join(p for p in paragraphs if p)
        credits = re.findall(r"(\d)(?:\s*-\s*(\d+))? credits?", text_)
        gen = re.search(r"\(Gen\.? ?Ed\.?:? ([^)]+)\)", text_)
        prereq = re.search(r"Prerequisites?:\s*(.+?)(?=\s*\d(?:\s*-\s*\d+)? credits?|$)", text_)
        subj = codes.norm(m[1])
        out.append({
            "code": f"{subj} {m[2]}", "subject": subj, "number": m[2], "title": m[3].strip(),
            "credits": [float(credits[-1][0]), float(credits[-1][1] or credits[-1][0])] if credits else None,
            "genEd": split_gen_ed(gen[1]) if gen else [], "description": text_,
            "prereq": prereq[1].strip() if prereq else "",
            "instructor": clean(instructor[1]) if instructor else "", "term": term,
        })
    return out


def parse_gen_ed_list(codes: Codes) -> list[tuple[str, str, str, list[str]]]:
    text = (CACHE / "gen-ed.html").read_text("utf-8")
    out = []
    for row in re.findall(r"(?s)<tr>(.*?)</tr>", text):
        cells = [clean(c) for c in re.findall(r"(?s)<td[^>]*>(.*?)</td>", row)]
        if len(cells) == 4 and re.match(r"(Fall|Spring|Summer|Winter) \d{4}", cells[0]):
            spans = codes.spans(cells[1])
            if spans:
                out.append((cells[0], spans[0][2], cells[2], split_gen_ed(cells[3])))
    return out


def prereq_groups(text: str, codes: Codes) -> list[list[str]]:
    """'A and (B or C)' -> [[A], [B, C]]. Empty when the wording is too loose to trust."""
    if not text:
        return []
    first = re.split(r"(?<=[a-z0-9)])\.\s", text)[0]
    groups = []
    for clause in re.split(r"\s+and\s+|;\s*|,\s+and\s+", re.sub(r"[()]", " ", first)):
        found = list(dict.fromkeys(c for _, _, c in codes.spans(clause)))
        # A clause naming no course ('R1', 'consent of instructor') is not checkable.
        if found:
            groups.append(found)
    return groups


def manifest() -> list[dict]:
    return json.loads((CACHE / "manifest.json").read_text("utf-8"))
