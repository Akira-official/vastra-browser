'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../electron/main/agent-contract.cjs');

test('contract v4 classifies reads, mutations, and consequential actions', () => {
  assert.equal(C.CONTRACT_VERSION, 4);
  assert.deepEqual(C.classifyCommand('page.get_text'), { kind: 'read', retryPolicy: 'automatic' });
  assert.equal(C.classifyCommand('interaction.click').kind, 'mutation');
  assert.equal(C.classifyCommand('forms.submit').kind, 'consequential');
});

test('legacy errors normalize to the stable v4 taxonomy', () => {
  assert.equal(C.normalizeErrorCode('STALE_SNAPSHOT'), C.ERROR.TARGET_STALE);
  assert.equal(C.normalizeErrorCode('', 'The extension disconnected'), C.ERROR.CONNECTION_LOST);
  assert.equal(C.normalizeErrorCode('', 'Verify you are human'), C.ERROR.CAPTCHA_REQUIRED);
});

test('retry decisions never blindly repeat unknown or human effects', () => {
  const safe = C.decideRetry({ command: 'page.get_text', errorCode: 'timeout', attempt: 1 });
  assert.equal(safe.retry, true);
  const mutation = C.decideRetry({ command: 'interaction.click', errorCode: 'timeout', effect: C.EFFECT.UNKNOWN, attempt: 1 });
  assert.equal(mutation.retry, false);
  assert.equal(mutation.verifyFirst, true);
  const captcha = C.decideRetry({ command: 'interaction.click', errorCode: 'captcha_required' });
  assert.equal(captcha.needsUser, true);
});

test('success and failure envelopes preserve contract evidence and recovery', () => {
  const success = C.successEnvelope({ command: 'page.get_text', result: { text: 'hello' }, evidence: { kind: 'snapshot', snapshotId: 's1' } });
  assert.equal(success.ok, true);
  assert.equal(success.contract.version, 4);
  assert.equal(success.effect, 'observed');
  assert.equal(success.evidence[0].snapshotId, 's1');
  const failed = C.failureEnvelope({ command: 'interaction.click', code: 'STALE_ELEMENT', message: 'detached' });
  assert.equal(failed.errorCode, 'target_stale');
  assert.equal(failed.retryPolicy, 'verify_first');
  assert.equal(failed.suggestedRecovery, 'reobserve_and_reacquire');
});

test('idempotency keys are unique while action signatures are stable', () => {
  const args = { id: 'tab-1', text: 'Send', expectedSnapshotId: 'old' };
  assert.equal(C.actionSignature('interaction.click', args), C.actionSignature('interaction.click', { id: 'tab-1', text: 'Send', expectedSnapshotId: 'new' }));
  assert.notEqual(C.createIdempotencyKey('interaction.click', args), C.createIdempotencyKey('interaction.click', args));
});
