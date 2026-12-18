import { handleHealth } from '../../src/worker.js';

export function onRequestGet(context) {
  return handleHealth(context.env);
}
