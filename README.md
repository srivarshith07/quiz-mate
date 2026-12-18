# QuizMate

QuizMate is a responsive college hackathon web app that turns lecture and study notes into interactive multiple-choice quizzes using the **Gemini API** and a **Node.js** backend.

## Features

- **Modern Purple & Blue Interface**: Responsive glassmorphic UI designed for desktop and mobile browsers.
- **Main Setup Screen**:
  - Custom QuizMate logo and heading
  - One-click sample study notes (Cellular Respiration, Data Structures & Big-O, Cold War Origins)
  - Study notes textarea with character counter
  - Difficulty selector (`Easy`, `Medium`, `Hard`)
  - Question count selector (`3`, `5`, `8`, or `10` questions)
  - Loading indicator and inline error handling
- **Interactive Quiz Screen**:
  - 4-option multiple-choice questions
  - Animated progress bar (`Question X of N`)
  - Previous, Next Question, and Submit Quiz buttons
- **Results & Review Screen**:
  - Score ring, percentage, and fraction (`score / total`)
  - Question-by-question answer review with AI-generated explanations
  - **Retry Quiz** and **Back to Notes** actions
- **Secure Backend Gemini Integration**: Reads `GEMINI_API_KEY` from an environment variable on the Node.js server so your API key is never exposed to the browser.

## Prerequisites

- **Node.js 18+** (tested on Node.js v22)
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/)

## Run Locally

1. **Open the project folder**:
   ```bash
   cd "c:\Users\mekal\OneDrive\Desktop\quiz mate"
   ```

2. **Set your Gemini API key** using an environment variable (pick one option):

   - **PowerShell (current session)**:
     ```powershell
     $env:GEMINI_API_KEY="your_actual_gemini_api_key"
     ```
   - **macOS / Linux (bash/zsh)**:
     ```bash
     export GEMINI_API_KEY="your_actual_gemini_api_key"
     ```
   - **Or create a `.env` file** from `.env.example`:
     ```powershell
     Copy-Item .env.example .env
     ```
     Then edit `.env` and replace `your_gemini_api_key_here` with your key.

3. **Start the Node.js server**:
   ```bash
   npm start
   ```
   *(No `npm install` step is required because the backend uses built-in Node.js modules.)*

4. **Open QuizMate in your browser**:
   Visit [http://localhost:3000](http://localhost:3000)

## Run Tests

```bash
npm test
```

## Project Structure

```text
quiz mate/
├── api/
│   ├── generate-quiz.js # Vercel serverless function for quiz generation
│   └── health.js        # Vercel serverless function for health check
├── lib/
│   └── quiz.js          # Shared validation and Gemini API integration
├── public/
│   ├── app.js           # Frontend quiz state, sample notes, and API calls
│   ├── index.html       # Responsive QuizMate UI markup
│   └── styles.css       # Purple & blue modern styling
├── src/
│   └── local-server.js  # Local Node.js static + API server
├── tests/
│   └── server.test.js   # Unit, local server & serverless handler tests
├── .env.example         # Environment variable template
├── .gitignore
├── package.json
├── README.md
└── vercel.json
```
