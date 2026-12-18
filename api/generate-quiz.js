import { validateQuizInput, generateQuizWithGemini } from '../lib/quiz.js';

async function parseRequestBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body ? JSON.parse(req.body) : {};
    }
    return req.body;
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  let body;
  try {
    body = await parseRequestBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON in request body.' });
    return;
  }

  const validation = validateQuizInput(body);
  if (!validation.valid) {
    sendJson(res, 400, { error: validation.error });
    return;
  }

  try {
    const quiz = await generateQuizWithGemini(validation.data);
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
}
