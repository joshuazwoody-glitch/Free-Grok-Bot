import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'free-grokbot-provider-test-'));
process.env.DB_PATH = path.join(testDir, 'providers.sqlite');
process.env.SESSION_SECRET = 'provider-test-session-secret-that-is-long-enough';
const { db } = await import('./db.js');
const providers = await import('./model-providers.js');

const userId = 'provider-test-user';
db.prepare('INSERT INTO users(id,email,name,created_at) VALUES (?,?,?,?)')
  .run(userId, 'provider-test@example.invalid', 'Provider Test', Date.now());

test('provider API keys are encrypted at rest and never returned by public settings', () => {
  const secret = 'gemini-secret-key-test-1234';
  providers.saveModelProvider(userId, 'gemini', 'gemini-2.5-flash', secret);
  const row = db.prepare('SELECT api_key_enc FROM model_provider_settings WHERE user_id=?').get(userId) as { api_key_enc: string };
  assert.notEqual(row.api_key_enc, secret);
  assert.match(row.api_key_enc, /^.+\..+\..+$/);
  assert.equal(providers.getModelProvider(userId).apiKey, secret);
  const publicSettings = providers.modelProviderPublic(userId);
  assert.equal(publicSettings.keyConfigured, true);
  assert.equal(JSON.stringify(publicSettings).includes(secret), false);
});

test('Ollama remains selectable without any API key', () => {
  providers.saveModelProvider(userId, 'ollama', 'qwen3:4b');
  const selected = providers.getModelProvider(userId);
  assert.equal(selected.provider, 'ollama');
  assert.equal(selected.model, 'qwen3:4b');
  assert.equal(selected.apiKey, 'ollama');
  assert.equal(providers.modelProviderPublic(userId).keyConfigured, true);
});

test('fallback keys are masked, tenant-scoped, and included only while enabled and healthy', () => {
  providers.saveModelProvider(userId, 'ollama', 'qwen3:4b');
  const saved = providers.addModelProviderKey(userId, 'groq', 'openai/gpt-oss-120b', 'groq-secret-key-5678');
  assert.equal(saved.maskedKey, '••••5678');
  const listed = providers.listModelProviderKeys(userId);
  assert.equal(listed.length, 1);
  assert.equal(JSON.stringify(listed).includes('groq-secret-key-5678'), false);
  assert.ok(providers.getModelFallbackProviders(userId).some((item) => item.provider === 'groq'));

  const groq = providers.getModelFallbackProviders(userId).find((item) => item.provider === 'groq')!;
  providers.markModelProviderKeyResult(userId, groq, false, 429);
  assert.ok(providers.listModelProviderKeys(userId)[0].cooldownUntil! > Date.now());
  assert.ok(!providers.getModelFallbackProviders(userId).some((item) => item.provider === 'groq'));

  providers.markModelProviderKeyResult(userId, groq, true);
  assert.equal(providers.listModelProviderKeys(userId)[0].cooldownUntil, null);
  assert.equal(providers.setModelProviderKeyEnabled(userId, saved.id, false), true);
  assert.ok(!providers.getModelFallbackProviders(userId).some((item) => item.provider === 'groq'));
  assert.equal(providers.removeModelProviderKey(userId, saved.id), true);
  assert.equal(providers.listModelProviderKeys(userId).length, 0);
});

test('provider settings reject unsupported providers and missing cloud keys', () => {
  assert.throws(() => providers.saveModelProvider(userId, 'not-a-provider' as any, 'some-model', 'some-secret'));
  assert.throws(() => providers.saveModelProvider(userId, 'gemini', 'gemini-2.5-flash', ''));
});

test.after(() => {
  db.close();
  fs.rmSync(testDir, { recursive: true, force: true });
});
