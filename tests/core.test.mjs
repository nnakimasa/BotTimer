import test from 'node:test';
import assert from 'node:assert/strict';
import { checkResponse, canRetry, failureKind, isInfraredId } from '../utils/apiResult.ts';
import { runWithRetry } from '../utils/retry.ts';
import { loadCredentials, readCredentials } from '../utils/credentials.ts';
import { isNewer } from '../utils/version.ts';

const kind = (s, b) => { try { checkResponse(s, b); return 'ok'; } catch (e) { return failureKind(e); } };

test('HTTP 200 でも statusCode が 100 以外なら失敗', () => {
  assert.equal(kind(200, { statusCode: 100 }), 'ok');
  assert.equal(kind(200, { statusCode: 161 }), 'offline');
  assert.equal(kind(200, { statusCode: 171 }), 'offline');
  assert.equal(kind(200, { statusCode: 152 }), 'device');
  assert.equal(kind(200, { statusCode: 190 }), 'server');
  assert.equal(kind(200, null), 'server');
  assert.equal(kind(200, {}), 'server');
  assert.equal(kind(401, { message: 'Unauthorized' }), 'auth');
  assert.equal(kind(429, null), 'limit');
  assert.equal(kind(500, null), 'server');
  assert.equal(failureKind(new TypeError('Network request failed')), 'network');
});

test('赤外線は、届いたか分からない失敗ではやり直さない', () => {
  assert.equal(isInfraredId('02-202008110034-13'), true);
  assert.equal(isInfraredId('C271111EC0AB'), false);
  assert.equal(isInfraredId('DEMO-PLUG-MINI-001'), false);
  for (const k of ['timeout', 'network', 'server']) {
    assert.equal(canRetry(k, true), false);
    assert.equal(canRetry(k, false), true);
  }
  assert.equal(canRetry('auth', false), false);
});

const run = (results, extra = {}) => {
  const waits = []; let calls = 0;
  const p = runWithRetry(async () => { const r = results[calls++]; if (r) throw new Error(r); }, {
    kindOf: e => e.message, canRetry: k => canRetry(k, false), isCancelled: () => false,
    sleep: async ms => { waits.push(ms); }, ...extra });
  return p.then(result => ({ result, calls, waits }));
};

test('失敗したら合計3回まで試す', async () => {
  assert.deepEqual(await run([null]), { result: { ok: true }, calls: 1, waits: [] });
  assert.deepEqual(await run(['network', 'offline', null]), { result: { ok: true }, calls: 3, waits: [5000, 15000] });
  assert.deepEqual(await run(['network', 'network', 'timeout', null]), { result: { ok: false, kind: 'timeout' }, calls: 3, waits: [5000, 15000] });
  assert.deepEqual(await run(['auth', null]), { result: { ok: false, kind: 'auth' }, calls: 1, waits: [] });
});

test('待っている間に取り消したら、もう送らない', async () => {
  let cancelled = false;
  const r = await run(['network', null], { isCancelled: () => cancelled, sleep: async () => { cancelled = true; } });
  assert.deepEqual(r.result, { ok: false, cancelled: true });
  assert.equal(r.calls, 1);
});

const box = (init = {}, fail = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: async k => m.get(k) ?? null,
    set: async (k, v) => { if (fail.set) throw new Error('x'); m.set(k, fail.corrupt ? v + '?' : v); },
    remove: async k => { m.delete(k); } };
};
const legacy = { token: 'T', secret: 'S', deviceId: 'D' };

test('1.0.0 の平文のトークンを移し、平文を消す', async () => {
  const b = box(); let plain = legacy;
  assert.deepEqual(await loadCredentials(legacy, b, async x => { plain = x; }), { token: 'T', secret: 'S' });
  assert.deepEqual(plain, { deviceId: 'D' });
  assert.deepEqual(await loadCredentials(plain, b, async () => assert.fail()), { token: 'T', secret: 'S' });
});

test('移すのに失敗したら、平文を残して動き続ける', async () => {
  for (const fail of [{ set: true }, { corrupt: true }]) {
    assert.deepEqual(await loadCredentials(legacy, box({}, fail), async () => assert.fail('平文を消した')), { token: 'T', secret: 'S' });
  }
});

test('入れ直したときは、前に残った値を消す', async () => {
  const b = box({ switchbot_token: 'OLD', switchbot_secret: 'OLD' });
  assert.deepEqual(await loadCredentials(null, b, async () => {}), { token: '', secret: '' });
  assert.deepEqual(await readCredentials(b), { token: '', secret: '' });
});

test('版の比べ方', () => {
  assert.equal(isNewer('1.10.0', '1.9.9'), true);
  assert.equal(isNewer('1.1.0', '1.1.0'), false);
  assert.equal(isNewer('1.0.9', '1.1.0'), false);
  assert.equal(isNewer('<html>', '1.1.0'), false);
});
