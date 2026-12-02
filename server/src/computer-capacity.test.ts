import test from 'node:test';
import assert from 'node:assert/strict';
import { assertBotComputerCapacity } from './computer-capacity.js';

test('allows provisioning below the configured per-user cap', () => {
  assert.doesNotThrow(() => assertBotComputerCapacity(0, 4));
  assert.doesNotThrow(() => assertBotComputerCapacity(3, 4));
});

test('blocks provisioning exactly at the cap and above it', () => {
  assert.throws(() => assertBotComputerCapacity(4, 4), /limit reached \(4\/4\)/);
  assert.throws(() => assertBotComputerCapacity(5, 4), /limit reached \(5\/4\)/);
});

test('rejects invalid capacity counts and limits', () => {
  assert.throws(() => assertBotComputerCapacity(-1, 4), /Invalid allocated/);
  assert.throws(() => assertBotComputerCapacity(1.5, 4), /Invalid allocated/);
  assert.throws(() => assertBotComputerCapacity(0, 0), /Invalid Bot computer limit/);
});
