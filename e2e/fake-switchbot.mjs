// 偽物の SwitchBot。自動試験だけで使う。本物へは何も送らない。
import http from 'node:http';
import crypto from 'node:crypto';

const TOKEN = 'TESTTOKEN';
const SECRET = 'TESTSECRET';
let mode = 'ok';
let log = [];

const signed = h => h.authorization === TOKEN && h.sign ===
  crypto.createHmac('sha256', SECRET).update(TOKEN + h.t + h.nonce).digest('base64');

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  let text = '';
  for await (const c of req) text += c;

  console.log(new Date().toISOString().slice(11, 19), req.method, req.url, text);

  // 試験の側から使う口
  if (url.pathname === '/test/mode') { mode = url.searchParams.get('to'); log = []; return send(200, { mode }); }
  if (url.pathname === '/test/expect') {
    const want = url.searchParams.get('log');
    for (let i = 0; i < 40 && log.join(',') !== want; i++) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1000)); // 余分に送っていないかも見る
    const got = log.join(',');
    console.log(got === want ? 'OK ' : 'NG ', 'want', want, 'got', got);
    return send(200, { ok: got === want, got });
  }

  if (!signed(req.headers)) { log.push('401'); return send(401, { message: 'Unauthorized' }); }
  if (url.pathname === '/devices') {
    return send(200, { statusCode: 100, body: { deviceList: [{ deviceId: 'C271111EC0AB', deviceName: 'Test Plug', deviceType: 'Plug Mini (JP)' }], infraredRemoteList: [] } });
  }
  if (url.pathname === '/devices/C271111EC0AB/commands') {
    const { command } = JSON.parse(text);
    log.push(command);
    return send(200, { statusCode: mode === 'offline' && command === 'turnOff' ? 161 : 100, body: {} });
  }
  send(404, {});
});

if (process.argv[1]?.endsWith('fake-switchbot.mjs')) server.listen(8787, () => console.log('fake SwitchBot :8787'));
