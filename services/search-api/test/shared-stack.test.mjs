import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createEcosystemServer } from '../../ecosystem-api/src/server.mjs';
import { loadConfig } from '../../ecosystem-api/src/config.mjs';
import { EcosystemStore } from '../../ecosystem-api/src/store.mjs';
import { generateSharedOverview } from '../src/nova.mjs';

const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
const close = server => new Promise(resolve => server.close(resolve));

test('Search signs a real HTTP request through the shared gateway to an authorized model', async () => {
  const secret = 'controlled-test-workload-key-not-for-production';
  let modelCalls = 0, invalidCitation = false;
  const model = http.createServer(async (request, response) => {
    const chunks = []; for await (const chunk of request) chunks.push(chunk);
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const context = JSON.parse(input.messages.find(message => message.role === 'user').content);
    assert.equal(request.headers.authorization, undefined);
    assert.equal(context.data_boundary, 'public');
    assert.equal(context.sources[0].id, 'source-1');
    assert.equal(context.sources[0].text, 'Only a controlled test passage.');
    modelCalls++;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer: 'A controlled test passage.', citation_ids: [invalidCitation ? 'source-unknown' : 'source-1'] }) } }], usage: { prompt_tokens: 50, completion_tokens: 12 } }));
  });
  const modelOrigin = await listen(model);
  const store = new EcosystemStore(':memory:');
  const config = loadConfig({ ECOSYSTEM_WORKLOAD_KEYS_JSON: JSON.stringify({ search: { secret, scopes: ['ai:public'] } }), ECOSYSTEM_MODEL_ROUTES_JSON: JSON.stringify([{ alias: 'test-route', endpoint: `${modelOrigin}/v1/chat/completions`, model: 'controlled-fixture-model', tasks: ['text'], boundaries: ['public'], input_cost_micros_per_million: 1, output_cost_micros_per_million: 1 }]) });
  const gateway = createEcosystemServer({ config, store });
  const origin = await listen(gateway);
  const sources = [{ id: 1, title: 'Controlled fixture', passage: 'Only a controlled test passage.', url: 'https://example.com/controlled-fixture' }];
  try {
    const answer = await generateSharedOverview('controlled integration', sources, { enabled: true, origin, secret });
    assert.equal(answer.generationRoute, 'shared-ecosystem-gateway');
    assert.deepEqual(answer.sections[0].citations, [1]);
    assert.equal(modelCalls, 1);
    const stored = store.db.prepare('SELECT charged_tokens FROM ai_usage').get();
    assert.equal(stored.charged_tokens, 62);
    const audit = JSON.stringify(store.db.prepare('SELECT * FROM audit').all());
    assert(!audit.includes('controlled integration')); assert(!audit.includes('Only a controlled test passage.')); assert(!audit.includes(secret));
    await assert.rejects(generateSharedOverview('controlled integration', sources, { enabled: true, origin, secret: 'incorrect-fixture-workload-key-32-bytes' }), { code: 'NOVA_PROVIDER_ERROR' });
    assert.equal(modelCalls, 1, 'unauthorized requests never reach the model');
    invalidCitation = true;
    await assert.rejects(generateSharedOverview('controlled integration', sources, { enabled: true, origin, secret }), { code: 'NOVA_PROVIDER_ERROR' });
    assert.equal(modelCalls, 2);
    assert.equal(store.db.prepare("SELECT count(*) AS total FROM ai_operations WHERE error_code='INVALID_MODEL_PROVENANCE'").get().total, 1);
  } finally { await close(gateway); store.close(); await close(model); }
});
