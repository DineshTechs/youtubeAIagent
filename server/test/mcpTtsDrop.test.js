import test from 'node:test';
import assert from 'node:assert/strict';
import {createMcpClient, mcpFetch, _resetMcpFetch} from '../src/services/media/mcpTts.js';

test('AI Awaaz: a connection that drops while the answer arrives is retried, not switched to the backup voice', async () => {
  let calls = 0;
  const ok = body => ({status: 200, ok: true, headers: {get: k => ({'content-type': 'application/json'})[k.toLowerCase()]}, text: async () => JSON.stringify(body)});
  const fetchImpl = async (url, opts) => {
    calls++;
    const req = JSON.parse(opts.body);
    if (req.method === 'tools/list' && calls === 3) {
      // Headers arrived, then the socket closed mid-body (what Node reports as "terminated").
      return {status: 200, ok: true, headers: {get: () => 'application/json'}, text: async () => { const e = new TypeError('terminated'); e.cause = {code: 'UND_ERR_SOCKET'}; throw e; }};
    }
    if (req.method === 'initialize') return ok({jsonrpc: '2.0', id: req.id, result: {protocolVersion: '2025-03-26'}});
    if (!req.id) return {status: 202, ok: true, headers: {get: () => ''}, text: async () => ''};
    return ok({jsonrpc: '2.0', id: req.id, result: {tools: [{name: 'tts'}]}});
  };
  const waits = [];
  const client = createMcpClient({url: 'https://mcp.example/mcp', apiKey: 'k', sleep: async ms => { waits.push(ms); }}, fetchImpl);
  const tools = await client.listTools();
  assert.equal(tools[0].name, 'tts');
  assert.equal(waits.length, 1, 'retried once after the drop');
});

test('AI Awaaz: a connection that keeps dropping mid-answer gives a clear error', async () => {
  const fetchImpl = async (url, opts) => {
    const req = JSON.parse(opts.body);
    if (!req.id) return {status: 202, ok: true, headers: {get: () => ''}, text: async () => ''};
    return {status: 200, ok: true, headers: {get: () => 'application/json'}, text: async () => { const e = new TypeError('terminated'); e.cause = {code: 'UND_ERR_SOCKET'}; throw e; }};
  };
  const client = createMcpClient({url: 'https://mcp.example/mcp', apiKey: 'k', sleep: async () => {}}, fetchImpl);
  await assert.rejects(client.listTools(), /connection dropped while AI Awaaz was answering \(UND_ERR_SOCKET\)/);
});

test('AI Awaaz requests use the shared connection pool, or plain fetch when undici is missing', async () => {
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (u, o) => { seen.push(u); return new Response('{}', {status: 200}); };
  try {
    _resetMcpFetch();
    const r = await mcpFetch('https://relay.example/x', {method: 'POST', body: '{}'});
    assert.equal(r.status, 200);
    let hasUndici = true; try { await import('undici'); } catch { hasUndici = false; }
    // Without undici the normal fetch answers; with it, the pool does (so the stub is not used).
    assert.equal(seen.length, hasUndici ? 0 : 1);
  } finally { globalThis.fetch = real; _resetMcpFetch(); }
});
