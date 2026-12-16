import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import {
  STANDARD_API_BODY_LIMIT,
  VOICE_UPLOAD_BODY_LIMIT,
  standardApiBodyLimit,
  voiceUploadBodyLimit,
} from './request-body-limits.js';

test('standard API middleware rejects oversized streamed bodies before the handler', async () => {
  const app = new Hono();
  app.post('/', standardApiBodyLimit, async (c) => {
    await c.req.json();
    return c.text('handled');
  });

  const response = await app.request('/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payload: 'x'.repeat(STANDARD_API_BODY_LIMIT) }),
  });

  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: 'request body too large' });
});

test('voice upload middleware permits the larger dictation allowance', async () => {
  const app = new Hono();
  app.post('/', voiceUploadBodyLimit, async (c) => {
    await c.req.text();
    return c.text('handled');
  });

  const response = await app.request('/', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: 'x'.repeat(1024 * 1024 + 1),
  });

  assert.equal(response.status, 200);
  assert.ok(VOICE_UPLOAD_BODY_LIMIT > 25 * 1024 * 1024);
});

test('voice upload middleware rejects bodies beyond its transport allowance', async () => {
  const app = new Hono();
  app.post('/', voiceUploadBodyLimit, (c) => c.text('handled'));

  const response = await app.request('/', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: 'x'.repeat(VOICE_UPLOAD_BODY_LIMIT + 1),
  });

  assert.equal(response.status, 413);
});
