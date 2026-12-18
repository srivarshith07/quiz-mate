import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const ALLOWED_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const MIN_NOTES_LENGTH = 30;
const MAX_NOTES_LENGTH = 25000;
const MIN_QUESTIONS = 1;
const MAX_QUESTIONS = 15;
const MAX_BODY_BYTES = 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

/**
 * Loads key=value pairs from a local .env file without overriding existing env vars.
 */
export function loadEnvFile(envPath = path.join(__dirname, '.env')) {
  if (!fsSync.existsSync(envPath)) {
    return;
  }

  const raw = fsSync.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function validateQuizInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }

  const notes = typeof payload.notes === 'string' ? payload.notes.trim() : '';
  if (notes.length < MIN_NOTES_LENGTH) {
    return {
      valid: false,
      error: `Please paste at least ${MIN_NOTES_LENGTH} characters of study notes so QuizMate can generate meaningful questions.`
    };
  }

  if (notes.length > MAX_NOTES_LENGTH) {
    return {
      valid: false,
      error: `Study notes are too long (${notes.length} characters). Please keep them under ${MAX_NOTES_LENGTH} characters.`
    };
  }

  const difficulty =
    typeof payload.difficulty === 'string' ? payload.difficulty.trim().toLowerCase() : '';
  if (!ALLOWED_DIFFICULTIES.has(difficulty)) {
    return {
      valid: false,
      error: 'Difficulty must be one of: easy, medium, or hard.'
    };
  }

  const questionCount = Number(payload.questionCount);
  if (!Number.isInteger(questionCount) || questionCount < MIN_QUESTIONS || questionCount > MAX_QUESTIONS) {
    return {
      valid: false,
      error: `Question count must be a whole number between ${MIN_QUESTIONS} and ${MAX_QUESTIONS}.`
    };
  }

  return {
    valid: true,
    data: { notes, difficulty, questionCount }
  };
}

export function buildGeminiRequestBody({ notes, difficulty, questionCount }) {
  const difficultyGuide = {
    easy: 'Focus on foundational definitions, key facts, and direct recall from the notes.',
    medium: 'Focus on conceptual understanding, relationships, and applying concepts from the notes.',
    hard: 'Focus on nuanced analysis, edge cases, multi-step reasoning, and tricky distractors.'
  }[difficulty];

  const prompt = [
    'You are QuizMate, an expert college tutor.',
    `Generate exactly ${questionCount} multiple-choice quiz questions strictly based on the provided study notes.`,
    `Difficulty level: ${difficulty.toUpperCase()}. ${difficultyGuide}`,
    'Rules:',
    '- Each question must have exactly 4 plausible answer options.',
    '- Exactly one option must be correct, indicated by zero-based correctIndex (0, 1, 2, or 3).',
    '- Write a concise, educational explanation for why the correct answer is right.',
    '- Do not include option prefixes like "A." or "1." inside the option strings.',
    '- Include a short, relevant quizTitle summarizing the notes topic.',
    '',
    'STUDY NOTES:',
    notes
  ].join('\n');

  return {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }]
      }
    ],
    generationConfig: {
      temperature: 0.4,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          quizTitle: { type: 'STRING' },
          questions: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                question: { type: 'STRING' },
                options: {
                  type: 'ARRAY',
                  items: { type: 'STRING' }
                },
                correctIndex: { type: 'INTEGER' },
                explanation: { type: 'STRING' }
              },
              required: ['question', 'options', 'correctIndex', 'explanation']
            }
          }
        },
        required: ['quizTitle', 'questions']
      }
    }
  };
}

export function normalizeQuizPayload(rawText, expectedCount) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Gemini returned an empty response.');
  }

  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Gemini returned malformed JSON. Please try generating again.');
  }

  if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error('Gemini did not return any quiz questions. Please try again.');
  }

  const normalizedQuestions = parsed.questions
    .slice(0, expectedCount)
    .map((item, idx) => {
      const question = typeof item?.question === 'string' ? item.question.trim() : '';
      const options = Array.isArray(item?.options)
        ? item.options.map((opt) => (typeof opt === 'string' ? opt.trim() : '')).filter(Boolean)
        : [];
      const correctIndex = Number(item?.correctIndex);
      const explanation = typeof item?.explanation === 'string' ? item.explanation.trim() : '';

      if (!question || options.length !== 4) {
        throw new Error(`Question ${idx + 1} did not include 4 valid options.`);
      }
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
        throw new Error(`Question ${idx + 1} had an invalid answer index.`);
      }

      return {
        id: idx + 1,
        question,
        options,
        correctIndex,
        explanation: explanation || `The correct answer is "${options[correctIndex]}".`
      };
    });

  const quizTitle =
    typeof parsed.quizTitle === 'string' && parsed.quizTitle.trim()
      ? parsed.quizTitle.trim()
      : 'Study Notes Quiz';

  return {
    quizTitle,
    questions: normalizedQuestions
  };
}

export async function generateQuizWithGemini(input, options = {}) {
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Set the GEMINI_API_KEY environment variable and restart the server.'
    );
    err.statusCode = 500;
    throw err;
  }

  const model = (options.model ?? process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim();
  const baseUrl = (
    options.baseUrl ??
    process.env.GEMINI_API_BASE_URL ??
    'https://generativelanguage.googleapis.com'
  )
    .trim()
    .replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;

  const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const requestBody = buildGeminiRequestBody(input);

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(45000)
    });
  } catch (networkErr) {
    const err = new Error(
      networkErr?.name === 'TimeoutError'
        ? 'Gemini API request timed out. Please try again.'
        : 'Unable to reach the Gemini API. Check your internet connection and try again.'
    );
    err.statusCode = 502;
    throw err;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const apiMessage = data?.error?.message || `Gemini API failed with status ${response.status}.`;
    const err = new Error(
      response.status === 401 || response.status === 403
        ? 'Invalid Gemini API key or insufficient permissions. Verify GEMINI_API_KEY.'
        : response.status === 429
          ? 'Gemini API rate limit reached. Please wait a moment and try again.'
          : apiMessage
    );
    err.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
    throw err;
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();

  try {
    return normalizeQuizPayload(text, input.questionCount);
  } catch (parseErr) {
    const err = new Error(parseErr.message || 'Failed to parse quiz response from Gemini.');
    err.statusCode = 502;
    throw err;
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('Request payload too large.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        const err = new Error('Invalid JSON in request body.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', () => {
      const err = new Error('Failed to read request body.');
      err.statusCode = 400;
      reject(err);
    });
  });
}

async function serveStaticFile(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  const publicRoot = path.resolve(PUBLIC_DIR);

  if (!resolved.startsWith(publicRoot + path.sep) && resolved !== publicRoot) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(resolved);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(content);
  } catch (err) {
    if (err?.code === 'ENOENT') {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    sendJson(res, 500, { error: 'Failed to serve static asset.' });
  }
}

export function createAppServer(options = {}) {
  return http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = decodeURIComponent(requestUrl.pathname);

    if (req.method === 'GET' && pathname === '/api/health') {
      const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
      sendJson(res, 200, {
        ok: true,
        hasApiKey: Boolean(apiKey && apiKey !== 'your_gemini_api_key_here'),
        model: (options.model ?? process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim()
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/generate-quiz') {
      try {
        const body = await readJsonBody(req);
        const validation = validateQuizInput(body);
        if (!validation.valid) {
          sendJson(res, 400, { error: validation.error });
          return;
        }

        const quiz = await generateQuizWithGemini(validation.data, options);
        sendJson(res, 200, {
          ...quiz,
          difficulty: validation.data.difficulty,
          questionCount: quiz.questions.length
        });
      } catch (err) {
        sendJson(res, err?.statusCode || 500, {
          error: err?.message || 'An unexpected error occurred while generating the quiz.'
        });
      }
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'API endpoint not found.' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }

    await serveStaticFile(pathname, res);
  });
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  loadEnvFile();
  const port = Number(process.env.PORT) || 3000;
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`QuizMate server running at http://localhost:${port}`);
  });
}
