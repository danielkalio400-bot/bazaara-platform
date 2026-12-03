import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { checkVerification, parseVerificationDecision } from './verification-provider.js';

const sessionId = 'ecf28353-cb2a-432b-b025-a62cde470d2d';
const binding = 'idv-a4e360ca-8d66-4b7f-91b2-dd08e0c5121f';
const identity = { type: 'NATIONAL_ID', country: 'NG' };
const startedAt = new Date(Date.now() - 30_000);
const decisionTime = new Date().toISOString();
const approved = {
  status: 'success',
  verification: {
    id: sessionId, vendorData: binding, status: 'approved', code: 9001, decisionTime,
    person: { firstName: 'Test', lastName: 'Driver' }, document: { type: 'ID_CARD', country: 'NG' },
  },
};

test('a signed document and selfie decision stays bound to the session and selected document', async t => {
  const environment = {
    DRIVE_VERIFF_SOLUTION: 'DOCUMENT_SELFIE',
    DRIVE_VERIFF_ENVIRONMENT: 'LIVE',
    DRIVE_VERIFF_IDV_API_KEY: 'fixture-key',
    DRIVE_VERIFF_IDV_SECRET: 'fixture-secret',
    DRIVE_VERIFF_API_BASE: 'https://stationapi.veriff.com',
  };
  const previous = Object.keys(environment).map(name => [name, process.env[name]] as const);
  Object.assign(process.env, environment);
  t.after(() => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const body = JSON.stringify(approved);
  const sign = (value: string) => createHmac('sha256', 'fixture-secret').update(value).digest('hex');
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, `https://stationapi.veriff.com/v1/sessions/${sessionId}/decision`);
    assert.equal(new Headers(init.headers).get('x-hmac-signature'), sign(sessionId));
    return new Response(body, { headers: { 'x-hmac-signature': sign(body) } });
  });
  const result = await checkVerification(sessionId, binding, startedAt, identity);
  assert.deepEqual(result, { status: 'PASSED', at: new Date(decisionTime) });
  assert.equal(fetchMock.mock.callCount(), 1);

  fetchMock.mock.mockImplementationOnce(async () => new Response(body));
  await assert.rejects(checkVerification(sessionId, binding, startedAt, identity), /could not confirm/);
});

test('an incorrect ID, wrong session, or liveness-only response cannot pass the ID check', () => {
  assert.equal(parseVerificationDecision(approved, sessionId, binding, startedAt, { ...identity, country: 'GB' }).status, 'FAILED');
  assert.throws(() => parseVerificationDecision(approved, sessionId, 'another-binding', startedAt, identity), /did not match/);
  assert.throws(() => parseVerificationDecision({
    ...approved,
    verification: { ...approved.verification, person: null, document: null },
  }, sessionId, binding, startedAt, identity), /dedicated Document \+ Selfie/);
});
