import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { server } from '../e2e/fake-switchbot.mjs';

test('偽物の SwitchBot が、署名と失敗を正しく返す', async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const sign = crypto.createHmac('sha256', 'TESTSECRET').update('TESTTOKEN1n').digest('base64');
  const cmd = (headers, command) => fetch(`${base}/devices/C271111EC0AB/commands`, { method: 'POST', headers, body: JSON.stringify({ command }) });
  const ok = { authorization: 'TESTTOKEN', sign, t: '1', nonce: 'n' };
  assert.equal((await cmd({ ...ok, sign: 'x' }, 'turnOff')).status, 401);
  await fetch(`${base}/test/mode?to=offline`);
  assert.equal((await (await cmd(ok, 'turnOn')).json()).statusCode, 100);
  assert.equal((await (await cmd(ok, 'turnOff')).json()).statusCode, 161);
  assert.equal((await (await fetch(`${base}/test/expect?log=turnOn,turnOff`)).json()).ok, true);
  server.closeAllConnections(); server.close();
});
