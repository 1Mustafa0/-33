import assert from 'node:assert/strict';
import {
  GeminiKeyPool,
  formatGeminiError,
  isDeadlineOrTimeoutError,
  isRetryableGeminiError,
  loadGeminiApiKeys,
} from '../src/server/geminiKeyPool';

// 1. Load up to 4 unique keys from env
const loaded = loadGeminiApiKeys({
  GEMINI_API_KEY: 'key-1',
  GEMINI_API_KEY_2: 'key-2',
  GEMINI_API_KEY_3: 'key-2', // duplicate ignored
  GEMINI_API_KEY_4: 'key-3',
  GEMINI_API_KEYS: 'key-4,key-5',
});
assert.deepEqual(loaded, ['key-1', 'key-2', 'key-3', 'key-4']);

// 2. Automatically fail over from exhausted key 1 -> 2 -> 3 -> 4 and keep active index
const pool = new GeminiKeyPool(['k1', 'k2', 'k3', 'k4']);
const calls: string[] = [];

const res1 = await pool.executeWithRotation(async (key) => {
  calls.push(key);
  if (key === 'k1') {
    throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
  }
  return `ok:${key}`;
}, () => 1000);

assert.equal(res1, 'ok:k2');
assert.deepEqual(calls, ['k1', 'k2']);
assert.equal(pool.getActiveIndex(), 1);

// Next call starts straight on k2 without hitting exhausted k1
const calls2: string[] = [];
const res2 = await pool.executeWithRotation(async (key) => {
  calls2.push(key);
  if (key === 'k2' || key === 'k3') {
    throw new Error('429 RESOURCE_EXHAUSTED');
  }
  return `ok:${key}`;
}, () => 2000);

assert.equal(res2, 'ok:k4');
assert.deepEqual(calls2, ['k2', 'k3', 'k4']);
assert.equal(pool.getActiveIndex(), 3);

// 3. When all 4 keys are exhausted, propagates the 429 error after trying available pool
await assert.rejects(
  () =>
    pool.executeWithRotation(async () => {
      throw new Error('429 RESOURCE_EXHAUSTED');
    }, () => 3000),
  /429/
);

// 4. 504 DEADLINE_EXCEEDED errors are treated as retryable and formatted cleanly as HTTP 504 (never 500)
const deadlineErr = new Error(
  '{"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}'
);
assert.equal(isDeadlineOrTimeoutError(deadlineErr), true);
assert.equal(isRetryableGeminiError(deadlineErr), true);
const formatted504 = formatGeminiError(deadlineErr, 1);
assert.equal(formatted504.status, 504);
assert.ok(formatted504.message.includes('504'));

console.log('KEY_ROTATION_TEST_PASS');
