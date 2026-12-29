import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { signRequest } from '../utils/sign.ts';
import { canRetry, failureMessage } from '../utils/apiResult.ts';
import { cleanSettings, DEFAULT_SETTINGS, mayCatchUp, migrateLegacyMinutes, parseRecord, parseTarget } from '../utils/settingsData.ts';

test('署名が、標準の計算と同じ', () => {
  for (let i = 0; i < 50; i++) {
    const [token, secret, nonce] = [96, 32, 13].map(n => crypto.randomBytes(n).toString('hex'));
    const t = String(1700000000000 + i);
    assert.equal(signRequest(token, secret, t, nonce), crypto.createHmac('sha256', secret).update(token + t + nonce).digest('base64'));
  }
});

test('壊れた記録でも、「入れた直後」と間違えない', () => {
  assert.equal(parseRecord(null), null);
  for (const bad of ['', '{', 'null', '[]', '3']) assert.deepEqual(parseRecord(bad), {});
  assert.deepEqual(cleanSettings(parseRecord('{')), DEFAULT_SETTINGS);
});

test('形の違う設定は初期値、正しい設定はそのまま', () => {
  const s = cleanSettings({ deviceId: 'D', initialSeconds: 10, warningSeconds: 'x', intervalSeconds: -1, startAction: 'boom', endAction: 'none', lockMode: true, extra: 1 });
  assert.deepEqual(s, { ...DEFAULT_SETTINGS, deviceId: 'D', initialSeconds: 10, endAction: 'none', lockMode: true });
  assert.deepEqual(migrateLegacyMinutes({ initialMinutes: 2, warningSeconds: 9, warningMinutes: 1 }), { initialSeconds: 120, warningSeconds: 9 });
});

test('進行中のタイマーの相手を読む', () => {
  assert.deepEqual(parseTarget('{"deviceId":"D","action":"off","demoMode":false}'), { deviceId: 'D', action: 'off', demoMode: false });
  for (const bad of [null, '{', '{"deviceId":"D"}', '{"deviceId":1,"action":"off"}']) assert.equal(parseTarget(bad), null);
});

test('遅れて開いたとき、切るのはいつでも、入れるのは5分まで', () => {
  assert.equal(mayCatchUp('off', 864e5), true);
  assert.equal(mayCatchUp('on', 6e4), true);
  assert.equal(mayCatchUp('on', 6e5), false);
});

test('設定が足りない失敗は、くり返さず、理由を伝える', () => {
  assert.equal(canRetry('setup', false), false);
  assert.match(failureMessage('setup'), /設定/);
});
