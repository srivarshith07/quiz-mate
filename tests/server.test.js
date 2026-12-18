import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createAppServer } from '../src/local-server.js';
import {
  validateQuizInput,
  normalizeQuizPayload,
  generateQuizWithGemini
} from '../lib/quiz.js';
import healthHandler from '../api/health.js';
import generateQuizHandler from '../api/generate-quiz.js';
import worker from '../src/worker.js';
import { onRequestGet as pagesHealthGet } from '../functions/api/health.js';
import { onRequestPost as pagesGeneratePost } from '../functions/api/generate-quiz.js';

function startServer(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

test('validateQuizInput rejects short notes and invalid parameters', () => {
  const shortRes = validateQuizInput({
    notes: 'Too short',
    difficulty: 'medium',
    questionCount: 5
  });
  assert.equal(shortRes.valid, false);
  assert.match(shortRes.error, /30 characters/);

  const diffRes = validateQuizInput({
    notes: 'Photosynthesis converts light energy into chemical energy in plants.',
    difficulty: 'extreme',
    questionCount: 5
  });
  assert.equal(diffRes.valid, false);

  const countRes = validateQuizInput({
    notes: 'Photosynthesis converts light energy into chemical energy in plants.',
    difficulty: 'easy',
    questionCount: 99
  });
  assert.equal(countRes.valid, false);
});

test('validateQuizInput accepts valid study notes', () => {
  const okRes = validateQuizInput({
    notes: '  Mitochondria generate most of the cell supply of ATP via oxidative phosphorylation.  ',
    difficulty: 'Hard',
    questionCount: '5'
  });
  assert.equal(okRes.valid, true);
  assert.equal(okRes.data.difficulty, 'hard');
  assert.equal(okRes.data.questionCount, 5);
});

test('normalizeQuizPayload parses fenced JSON and validates options', () => {
  const fenced = [
    '```json',
    JSON.stringify({
      quizTitle: 'Cell Biology',
      questions: [
        {
          question: 'Where does glycolysis occur?',
          options: ['Nucleus', 'Cytoplasm', 'Golgi apparatus', 'Lysosome'],
          correctIndex: 1,
          explanation: 'Glycolysis takes place in the cytoplasm without requiring oxygen.'
        }
      ]
    }),
    '```'
  ].join('\n');

  const normalized = normalizeQuizPayload(fenced, 3);
  assert.equal(normalized.quizTitle, 'Cell Biology');
  assert.equal(normalized.questions.length, 1);
  assert.equal(normalized.questions[0].correctIndex, 1);
  assert.equal(normalized.questions[0].options.length, 4);
});

test('GET / serves QuizMate HTML and /api/health reports status', async () => {
  const app = createAppServer({ apiKey: '' });
  const baseUrl = await startServer(app);

  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /QuizMate/);
    assert.match(html, /Generate Quiz/);

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.hasApiKey, false);
  } finally {
    await closeServer(app);
  }
});

test('POST /api/generate-quiz returns clear error when GEMINI_API_KEY is missing', async () => {
  const app = createAppServer({ apiKey: '' });
  const baseUrl = await startServer(app);

  try {
    const res = await fetch(`${baseUrl}/api/generate-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        notes: 'Binary search works on sorted arrays in O(log n) time by halving the search interval.',
        difficulty: 'medium',
        questionCount: 3
      })
    });

    assert.equal(res.status, 500);
    const payload = await res.json();
    assert.match(payload.error, /GEMINI_API_KEY/);
  } finally {
    await closeServer(app);
  }
});

test('POST /api/generate-quiz calls Gemini endpoint and returns structured quiz', async () => {
  let receivedApiKey = null;
  const mockGeminiServer = http.createServer((req, res) => {
    receivedApiKey = req.headers['x-goog-api-key'];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    quizTitle: 'Algorithms Review',
                    questions: [
                      {
                        question: 'What is the time complexity of binary search on a sorted array?',
                        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
                        correctIndex: 1,
                        explanation: 'Binary search halves the remaining search space on each step.'
                      },
                      {
                        question: 'Which data structure follows LIFO order?',
                        options: ['Queue', 'Heap', 'Stack', 'Graph'],
                        correctIndex: 2,
                        explanation: 'A stack pops the most recently pushed element first (LIFO).'
                      },
                      {
                        question: 'What is the average lookup time of a hash table?',
                        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
                        correctIndex: 0,
                        explanation: 'A hash function maps keys directly to buckets in O(1) average time.'
                      }
                    ]
                  })
                }
              ]
            }
          }
        ]
      })
    );
  });

  const mockGeminiUrl = await startServer(mockGeminiServer);
  const app = createAppServer({
    apiKey: 'test-gemini-key',
    baseUrl: mockGeminiUrl,
    model: 'gemini-3.5-flash-lite'
  });
  const appUrl = await startServer(app);

  try {
    const res = await fetch(`${appUrl}/api/generate-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        notes: 'Binary search runs in O(log n). Stacks are LIFO. Hash tables have O(1) average lookup.',
        difficulty: 'medium',
        questionCount: 3
      })
    });

    assert.equal(res.status, 200);
    assert.equal(receivedApiKey, 'test-gemini-key');

    const data = await res.json();
    assert.equal(data.quizTitle, 'Algorithms Review');
    assert.equal(data.difficulty, 'medium');
    assert.equal(data.questionCount, 3);
    assert.equal(data.questions.length, 3);
    assert.equal(data.questions[0].options.length, 4);
    assert.ok(data.questions[0].explanation.length > 0);
  } finally {
    await closeServer(app);
    await closeServer(mockGeminiServer);
  }
});

test('Vercel serverless handlers (api/health and api/generate-quiz) validate and respond properly', async () => {
  function createMockRes() {
    const headers = {};
    let body = '';
    return {
      statusCode: 200,
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      end(chunk) {
        if (chunk) body += chunk;
      },
      json() {
        return JSON.parse(body);
      }
    };
  }

  const healthRes = createMockRes();
  healthHandler({ method: 'GET' }, healthRes);
  assert.equal(healthRes.statusCode, 200);
  assert.equal(healthRes.json().ok, true);

  const badRes = createMockRes();
  await generateQuizHandler(
    { method: 'POST', body: { notes: 'short', difficulty: 'easy', questionCount: 3 } },
    badRes
  );
  assert.equal(badRes.statusCode, 400);
  assert.match(badRes.json().error, /30 characters/);
});

test('Cloudflare Worker and Pages Functions handle health and validation', async () => {
  const healthResp = await worker.fetch(
    new Request('https://example.workers.dev/api/health', { method: 'GET' }),
    { GEMINI_API_KEY: 'cf-test-key' }
  );
  assert.equal(healthResp.status, 200);
  const healthData = await healthResp.json();
  assert.equal(healthData.ok, true);
  assert.equal(healthData.hasApiKey, true);

  const pagesHealthResp = await pagesHealthGet({ env: { GEMINI_API_KEY: 'cf-test-key' } });
  assert.equal(pagesHealthResp.status, 200);
  assert.equal((await pagesHealthResp.json()).hasApiKey, true);

  const badWorkerResp = await worker.fetch(
    new Request('https://example.workers.dev/api/generate-quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: 'short', difficulty: 'medium', questionCount: 3 })
    }),
    { GEMINI_API_KEY: 'cf-test-key' }
  );
  assert.equal(badWorkerResp.status, 400);
  assert.match((await badWorkerResp.json()).error, /30 characters/);

  const badPagesResp = await pagesGeneratePost({
    request: new Request('https://example.pages.dev/api/generate-quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: 'short', difficulty: 'medium', questionCount: 3 })
    }),
    env: { GEMINI_API_KEY: 'cf-test-key' }
  });
  assert.equal(badPagesResp.status, 400);
});

test('generateQuizWithGemini falls back to next model on 503 high-demand error', async () => {
  const calledUrls = [];
  const fakeFetch = async (url) => {
    calledUrls.push(url);
    if (calledUrls.length === 1) {
      return new Response(
        JSON.stringify({ error: { message: 'This model is currently experiencing high demand.' } }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    quizTitle: 'DBMS Basics',
                    questions: [
                      {
                        question: 'What does ACID stand for in databases?',
                        options: [
                          'Atomicity, Consistency, Isolation, Durability',
                          'Access, Control, Index, Data',
                          'Array, Cache, Input, Disk',
                          'Atomic, Column, Integrity, Design'
                        ],
                        correctIndex: 0,
                        explanation: 'ACID properties guarantee reliable database transactions.'
                      }
                    ]
                  })
                }
              ]
            }
          }
        ]
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const quiz = await generateQuizWithGemini(
    {
      notes: 'DBMS stores, queries, and secures data with ACID transactions.',
      difficulty: 'easy',
      questionCount: 1
    },
    { apiKey: 'test-key', model: 'gemini-3.5-flash-lite', fetchImpl: fakeFetch }
  );

  assert.equal(calledUrls.length, 2);
  assert.match(calledUrls[0], /gemini-3\.5-flash-lite/);
  assert.match(calledUrls[1], /gemini-3\.5-flash:/);
  assert.equal(quiz.quizTitle, 'DBMS Basics');
  assert.equal(quiz.questions.length, 1);
});
