import { handleGenerateQuiz } from '../../src/worker.js';

export function onRequestPost(context) {
  return handleGenerateQuiz(context.request, context.env);
}
