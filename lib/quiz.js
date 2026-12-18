const ALLOWED_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const MIN_NOTES_LENGTH = 30;
const MAX_NOTES_LENGTH = 25000;
const MIN_QUESTIONS = 1;
const MAX_QUESTIONS = 15;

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

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest'
];

export async function generateQuizWithGemini(input, options = {}) {
  const procEnv = typeof process !== 'undefined' && process?.env ? process.env : {};
  const apiKey = (options.apiKey ?? procEnv.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Set the GEMINI_API_KEY environment variable and restart the server.'
    );
    err.statusCode = 500;
    throw err;
  }

  const primaryModel = (options.model ?? procEnv.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim();
  const baseUrl = (
    options.baseUrl ??
    procEnv.GEMINI_API_BASE_URL ??
    'https://generativelanguage.googleapis.com'
  )
    .trim()
    .replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const requestBody = buildGeminiRequestBody(input);

  const candidateModels = options.disableFallback
    ? [primaryModel]
    : [...new Set([primaryModel, ...FALLBACK_MODELS])];

  let lastErr = null;

  for (let i = 0; i < candidateModels.length; i += 1) {
    const model = candidateModels[i];
    const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;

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
      lastErr = new Error(
        networkErr?.name === 'TimeoutError'
          ? 'Gemini API request timed out. Please try again.'
          : 'Unable to reach the Gemini API. Check your internet connection and try again.'
      );
      lastErr.statusCode = 502;
      continue;
    }

    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const apiMessage = data?.error?.message || `Gemini API failed with status ${response.status}.`;
      const isTransient = response.status === 503 || response.status === 429;
      lastErr = new Error(
        response.status === 401 || response.status === 403
          ? 'Invalid Gemini API key or insufficient permissions. Verify GEMINI_API_KEY.'
          : response.status === 429
            ? 'Gemini API rate limit reached. Please wait a moment and try again.'
            : apiMessage
      );
      lastErr.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;

      if (isTransient && i < candidateModels.length - 1) {
        continue;
      }
      throw lastErr;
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

  throw lastErr || new Error('Gemini API request failed. Please try again.');
}
