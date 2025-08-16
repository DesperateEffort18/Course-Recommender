import requests
from bs4 import BeautifulSoup
import json

URL = "https://www.cics.umass.edu/ugrad-education/courses"  # Example UMass courses page

def scrape_courses():
    response = requests.get(URL)
    response.raise_for_status()  # Will raise an error if request fails
    soup = BeautifulSoup(response.text, "html.parser")

    # Find all course blocks in the order they appear
    # You might need to adjust the selector depending on actual HTML
    course_elements = soup.select(".view-content .views-row")

    courses = []
    for course in course_elements:
        title = course.find("h3").get_text(strip=True) if course.find("h3") else ""
        instructor = course.find("p", class_="instructor").get_text(strip=True) if course.find("p", class_="instructor") else "TBA"
        description = course.find("div", class_="course-description").get_text(strip=True) if course.find("div", class_="course-description") else ""

        # Just an example — difficulty estimation would be separate logic
        difficulty = None

        courses.append({
            "title": title,
            "instructor": instructor,
            "description": description,
            "difficulty": difficulty
        })

    # Save as a list in JSON — preserves order
    with open("courses.json", "w", encoding="utf-8") as f:
        json.dump(courses, f, indent=4, ensure_ascii=False)

    print(f"Scraped {len(courses)} courses in page order.")

if __name__ == "__main__":
    scrape_courses()
