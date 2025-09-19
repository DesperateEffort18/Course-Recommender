import os
import json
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


def simple_keyword_rank(courses, interests):
    """
    Fallback ranking: count keyword matches in title/description.
    Returns top 5 with naive difficulty estimates.
    """
    interests = [kw.strip().lower() for kw in interests if kw.strip()]
    scored = []
    for c in courses:
        text = (c.get("title", "") + " " + c.get("description", "")).lower()
        score = sum(text.count(kw) for kw in interests) if interests else 0
        scored.append((score, c))
    scored.sort(key=lambda x: x[0], reverse=True)
    top = [c for s, c in scored[:5]]

    # Add naive difficulty (length-based heuristic)
    for item in top:
        desc_len = len(item.get("description", ""))
        if desc_len > 800:
            diff = 5
        elif desc_len > 500:
            diff = 4
        elif desc_len > 300:
            diff = 3
        elif desc_len > 150:
            diff = 2
        else:
            diff = 1
        item["difficulty"] = diff
        item["reason"] = "Matches your interests" if interests else "General recommendation"
    return top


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
recommend 5 courses from the list below. Exclude any already taken (they've been removed). 
For each recommendation, provide:

- Title (as it is from the list)
- number of credits
- One-sentence reason referencing the course content
- If helpful, mention instructor
- For each course provided, identify required prerequisites for cs majors by specifying what classes are needed. If no prerequisites are listed, instead provide a short description of what background knowledge or skills would be beneficial to know before taking the course.

Courses to choose from (title, instructor, description):
{compact_courses}

Return as clean, human readable bullet points.
"""
        try:
            ai_text = llm.invoke(prompt).content
            return render_template("recommendations.html", recommendations=ai_text)
        except Exception as e:
            # On any AI error, fall back
            print("AI error, falling back:", e)

    # Fallback (no API key or import fail): simple keyword ranking
    top = simple_keyword_rank(available, interests)
    # Render a readable fallback
    lines = []
    for item in top:
        lines.append(
            f"- {item.get('title')} — Difficulty: {item.get('difficulty', 'N/A')} — "
            f"{item.get('reason', '')} — Instructor: {item.get('instructor', 'N/A')}"
        )
    text = "\n".join(lines) if lines else "No recommendations found."
    return render_template("recommendations.html", recommendations=text)


if __name__ == "__main__":
    app.run(debug=True)