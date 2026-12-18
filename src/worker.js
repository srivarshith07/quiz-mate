import { validateQuizInput, generateQuizWithGemini } from '../lib/quiz.js';

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

export function handleHealth(env = {}) {
  const apiKey = String(env.GEMINI_API_KEY ?? '').trim();
  const model = String(env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim();

  return jsonResponse(200, {
    ok: true,
    hasApiKey: Boolean(apiKey && apiKey !== 'your_gemini_api_key_here'),
    model
  });
}

export async function handleGenerateQuiz(request, env = {}) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON in request body.' });
  }

  const validation = validateQuizInput(body);
  if (!validation.valid) {
    return jsonResponse(400, { error: validation.error });
  }

  try {
    const quiz = await generateQuizWithGemini(validation.data, {
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL,
      baseUrl: env.GEMINI_API_BASE_URL
    });

    return jsonResponse(200, {
      ...quiz,
      difficulty: validation.data.difficulty,
      questionCount: quiz.questions.length
    });
  } catch (err) {
    return jsonResponse(err?.statusCode || 500, {
      error: err?.message || 'An unexpected error occurred while generating the quiz.'
    });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      if (request.method !== 'GET') {
        return jsonResponse(405, { error: 'Method not allowed.' });
      }
      return handleHealth(env);
    }

    if (url.pathname === '/api/generate-quiz') {
      if (request.method !== 'POST') {
        return jsonResponse(405, { error: 'Method not allowed.' });
      }
      return handleGenerateQuiz(request, env);
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse(404, { error: 'API endpoint not found.' });
    }

    return new Response('Not found', { status: 404 });
  }
};
