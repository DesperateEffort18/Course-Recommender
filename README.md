# AI Course Recommender

A Flask web application that recommends computer science courses based on your interests and previously taken courses.

## Setup Instructions

### 1. Install Python Dependencies

Make sure you have Python 3.7+ installed. Then install the required packages:

```bash
pip install -r requirements.txt
```

### 2. (Optional) Set up OpenAI API Key for AI Recommendations

If you want to use AI-powered recommendations, create a `.env` file in the project root with your OpenAI API key:

```
OPENAI_API_KEY=your_api_key_here
```

**Note:** The app will work without an API key, but it will use a simpler keyword-based matching system instead of AI recommendations.

### 3. Run the Application

```bash
python app.py
```

The application will start on `http://127.0.0.1:5000` (or `http://localhost:5000`).

Open your web browser and navigate to that URL to use the course recommender.

## Features

- Browse all available courses
- Select courses you've already taken
- Enter your interests (comma-separated)
- Get personalized course recommendations
- AI-powered recommendations (if API key is provided)
- Fallback keyword-based matching (if no API key)

## Project Structure

- `app.py` - Main Flask application
- `courses.json` - Course data
- `templates/` - HTML templates
- `static/` - CSS and JavaScript files
- `requirements.txt` - Python dependencies
- `scrape_courses.py` - Script to scrape course data (if needed)
