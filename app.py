import os
import json
import re
from flask import Flask, render_template, request
from dotenv import load_dotenv

# Optional: AI recommender
USE_AI = True

# Try to import LangChain + OpenAI; if anything fails we'll fall back
try:
    from langchain_openai import ChatOpenAI
except Exception:
    USE_AI = False

load_dotenv()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
if not OPENAI_API_KEY:
    USE_AI = False  # fallback if no key

app = Flask(__name__)

# Load course data
with open("courses.json", "r", encoding="utf-8") as f:
    COURSE_LIST = json.load(f)


def parse_ai_response(text):
    """
    Parse AI response text into structured course recommendations.
    Handles both formatted text responses with **Title:** format and other variations.
    """
    courses = []
    
    # Split text into potential course blocks (separated by double newlines or numbered lists)
    # Try multiple splitting strategies
    blocks = re.split(r'\n\s*\n\s*\n|(?=\*\*Title:|\d+\.\s*\*\*Title:|Title:)', text, flags=re.IGNORECASE)
    
    for block in blocks:
        if not block.strip() or len(block.strip()) < 20:
            continue
            
        course = {}
        
        # Extract title - handle both **Title:** and Title: formats
        title_patterns = [
            r'\*\*Title:\*\*\s*(.+?)(?:\n|$)',
            r'Title:\s*(.+?)(?:\n|$)',
            r'\*\*Title:\s*(.+?)(?:\n|$)',
        ]
        for pattern in title_patterns:
            title_match = re.search(pattern, block, re.IGNORECASE | re.MULTILINE)
            if title_match:
                course['title'] = title_match.group(1).strip().strip('*')
                break
        
        # Extract credits - handle both **Credits:** and Credits: formats
        credits_patterns = [
            r'\*\*Credits?:\*\*\s*(\d+)',
            r'Credits?:\s*(\d+)',
            r'\*\*Credits?:\s*(\d+)',
        ]
        for pattern in credits_patterns:
            credits_match = re.search(pattern, block, re.IGNORECASE)
            if credits_match:
                course['credits'] = int(credits_match.group(1))
                break
        
        # Extract reason
        reason_patterns = [
            r'\*\*Reason:\*\*\s*(.+?)(?:\n\s*\*\*(?:Instructor|Prerequisite)|$)',
            r'Reason:\s*(.+?)(?:\n\s*(?:Instructor|Prerequisite)|$)',
            r'\*\*Reason:\s*(.+?)(?:\n\s*\*\*(?:Instructor|Prerequisite)|$)',
        ]
        for pattern in reason_patterns:
            reason_match = re.search(pattern, block, re.IGNORECASE | re.DOTALL)
            if reason_match:
                course['reason'] = reason_match.group(1).strip().strip('*')
                break
        
        # Extract instructor
        instructor_patterns = [
            r'\*\*Instructor:\*\*\s*(.+?)(?:\n\s*\*\*Prerequisite|$)',
            r'Instructor:\s*(.+?)(?:\n\s*Prerequisite|$)',
            r'\*\*Instructor:\s*(.+?)(?:\n\s*\*\*Prerequisite|$)',
        ]
        for pattern in instructor_patterns:
            instructor_match = re.search(pattern, block, re.IGNORECASE | re.DOTALL)
            if instructor_match:
                course['instructor'] = instructor_match.group(1).strip().strip('*')
                break
        
        # Extract prerequisites
        prereq_patterns = [
            r'\*\*Prerequisites?:\*\*\s*(.+?)(?:\n\n|\n\s*(?:\d+\.|\*\*Title:)|$)',
            r'Prerequisites?:\s*(.+?)(?:\n\n|\n\s*(?:\d+\.|Title:)|$)',
            r'\*\*Prerequisites?:\s*(.+?)(?:\n\n|\n\s*(?:\d+\.|\*\*Title:)|$)',
        ]
        for pattern in prereq_patterns:
            prereq_match = re.search(pattern, block, re.IGNORECASE | re.DOTALL)
            if prereq_match:
                course['prerequisites'] = prereq_match.group(1).strip().strip('*')
                break
        
        # Only add course if we found at least a title
        if course.get('title'):
            courses.append(course)
    
    # If parsing failed, try a simpler approach - look for course codes
    if not courses:
        course_code_pattern = r'([A-Z]+\s+\d+[A-Z]?(?::|\s)[^\n]+)'
        matches = list(re.finditer(course_code_pattern, text))
        for match in matches[:5]:
            title = match.group(1).strip().rstrip(':')
            start = match.start()
            # Find the end of this course block
            next_match_start = matches[matches.index(match) + 1].start() if matches.index(match) + 1 < len(matches) else len(text)
            block_text = text[start:next_match_start]
            
            course = {'title': title}
            
            # Try to extract credits
            cred_match = re.search(r'(\d+)\s*credits?', block_text, re.IGNORECASE)
            if cred_match:
                course['credits'] = int(cred_match.group(1))
            else:
                course['credits'] = 3  # default
            
            courses.append(course)
    
    return courses[:5]


def simple_keyword_rank(courses, interests):
    """
    Fallback ranking: count keyword matches in title/description.
    Returns top 5 with structured format.
    """
    interests = [kw.strip().lower() for kw in interests if kw.strip()]
    scored = []
    for c in courses:
        text = (c.get("title", "") + " " + c.get("description", "")).lower()
        score = sum(text.count(kw) for kw in interests) if interests else 0
        scored.append((score, c))
    scored.sort(key=lambda x: x[0], reverse=True)
    top = [c for s, c in scored[:5]]

    # Format as structured recommendations
    recommendations = []
    for item in top:
        # Extract credits from description if available
        credits = 3  # default
        desc = item.get("description", "")
        cred_match = re.search(r'(\d+)\s*credits?', desc, re.IGNORECASE)
        if cred_match:
            credits = int(cred_match.group(1))
        
        recommendations.append({
            "title": item.get("title", "N/A"),
            "credits": credits,
            "reason": "Matches your interests: " + ", ".join(interests) if interests else "General recommendation",
            "instructor": item.get("instructor", "N/A"),
            "prerequisites": "See course description for prerequisites" if item.get("description") else "No prerequisites listed"
        })
    return recommendations


@app.route("/", methods=["GET"])
def index():
    # Sort entries in a friendly, stable way
    def key(c):
        # Try to sort by numeric code inside title if present
        # e.g., "COMPSCI 383: Artificial Intelligence"
        t = c.get("title", "")
        parts = t.split()
        # attempt to find a number token
        num = None
        for p in parts:
            if p.rstrip(":").isdigit():
                num = int(p.rstrip(":"))
                break
        return (parts[0] if parts else "", num if num is not None else 0, t)
    sorted_courses = sorted(COURSE_LIST, key=key)
    return render_template("index.html", courses=sorted_courses)


@app.route("/recommend", methods=["POST"])
def recommend():
    taken = request.form.getlist("taken_courses")
    interests_str = request.form.get("interests", "")
    interests = [s.strip() for s in interests_str.split(",") if s.strip()]

    # Filter out taken courses by exact title match (title is unique: code + name)
    available = [c for c in COURSE_LIST if c.get("title") not in set(taken)]

    if USE_AI:
        # Build a compact list to keep prompt size reasonable
        compact_courses = [
            {
                "title": c.get("title"),
                "instructor": c.get("instructor"),
                "description": (c.get("description") or "")[:800]  # truncate to reduce token usage
            }
            for c in available
        ]

        llm = ChatOpenAI(temperature=0, model="gpt-4o-mini")
        prompt = f"""
You are an academic advisor for UMass Computer science. Based on the student's interests {interests},
recommend exactly 5 courses from the list below. Exclude any already taken (they've been removed). 
For each recommendation, provide the following information in this exact format:

**Title:** [exact title from the list]
**Credits:** [number of credits]
**Reason:** [one-sentence reason referencing the course content and how it relates to the student's interests]
**Instructor:** [instructor name from the list]
**Prerequisites:** [required prerequisites for cs majors. If no prerequisites are listed in the description, provide a short description of what background knowledge or skills would be beneficial to know before taking the course]

Courses to choose from (title, instructor, description):
{json.dumps(compact_courses[:50], indent=2)}

Return each course recommendation separated by two blank lines. Use the exact format shown above with **Title:**, **Credits:**, **Reason:**, **Instructor:**, and **Prerequisites:** labels.
"""
        try:
            ai_text = llm.invoke(prompt).content
            parsed_courses = parse_ai_response(ai_text)
            
            # If parsing failed, use the raw text but try to extract at least titles
            if not parsed_courses:
                # Fallback: create basic structure from text
                parsed_courses = [{"title": "See recommendations below", "raw_text": ai_text}]
            
            return render_template("recommendations.html", 
                                 courses=parsed_courses, 
                                 interests=interests,
                                 raw_text=ai_text if not parsed_courses else None)
        except Exception as e:
            # On any AI error, fall back
            print("AI error, falling back:", e)

    # Fallback (no API key or import fail): simple keyword ranking
    recommendations = simple_keyword_rank(available, interests)
    return render_template("recommendations.html", 
                         courses=recommendations, 
                         interests=interests,
                         raw_text=None)


if __name__ == "__main__":
    app.run(debug=True)