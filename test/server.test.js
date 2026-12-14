const { test } = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process'), http = require('node:http'), net = require('node:net'), path = require('node:path');
const WebSocket = require('ws');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function start(env = {}) { return new Promise((res, rej) => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, WEDGE: '0', PORT: String(port), ...env } });
  let out = ''; p.stdout.on('data', d => { out += d; if (out.includes('Scanner server')) res({ port, stop: () => p.kill() }); });
  p.on('exit', c => rej(new Error('server exited ' + c + ' ' + out))); setTimeout(() => rej(new Error('start timeout')), 5000);
}); }
const get = (port, p) => new Promise((res, rej) => http.get({ port, host: '127.0.0.1', path: p }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => res({ status: r.statusCode, body: b })); }).on('error', rej));
const raw = (port, line) => new Promise(res => { const s = net.connect(port, '127.0.0.1', () => s.write(line + '\r\nHost: x\r\n\r\n')); let b = ''; s.on('data', d => b += d); s.on('close', () => res(b)); setTimeout(() => { s.destroy(); }, 500); });
const open = (url, opts) => new Promise((res, rej) => { const w = new WebSocket(url, opts); w.on('open', () => res(w)); w.on('error', rej); });
const collect = w => { const a = []; w.on('message', m => a.push(JSON.parse(m))); return a; };

test('serves page, health, blocks traversal', async () => {
  const s = await start(); try {
    assert.equal((await get(s.port, '/')).status, 200);
    assert.equal((await get(s.port, '/zxing.min.js')).status, 200);
    assert.equal((await get(s.port, '/health')).body, 'ok');
    for (const p of ['/../server.js', '/%2e%2e/server.js', '/..%2fserver.js', '/%00', '/%E0%A4%A'])
      assert.notEqual((await get(s.port, p)).status, 200, p);
    assert.doesNotMatch(await raw(s.port, 'GET /../package.json HTTP/1.1'), /usb-phone-scanner/);
  } finally { s.stop(); }
});

test('relays scans, acks, dedupes retries and bursts, strips control chars', async () => {
  const s = await start(); try {
    const l = await open(`ws://127.0.0.1:${s.port}/?role=listener`), got = collect(l);
    const c = await open(`ws://127.0.0.1:${s.port}/?role=scanner`), acks = collect(c);
    const send = o => c.send(JSON.stringify({ type: 'scan', ...o }));
    send({ id: 'a', code: '111', format: 'ean_13' });
    await sleep(100); send({ id: 'a', code: '111' });          // retry after lost ack: acked, not relayed
    send({ id: 'b', code: '111' });                            // same code in burst window: acked, not relayed
    send({ id: 'c', code: 'AB\x00C\n' });                      // sanitized
    send({ id: 'd', code: '\x00\n' });                         // empty after clean: ignored entirely
    await sleep(300);
    assert.deepEqual(got.map(m => m.code), ['111', 'ABC']);
    assert.equal(got[0].format, 'ean_13');
    assert.deepEqual(acks.map(m => m.id), ['a', 'a', 'b', 'c']);
    await sleep(900); send({ id: 'e', code: '111' }); await sleep(200);   // after window: legit rescan
    assert.equal(got.length, 3);
  } finally { s.stop(); }
});

test('rejects foreign / null origin, accepts same origin, survives bad input', async () => {
  const s = await start(); try {
    const u = `ws://127.0.0.1:${s.port}/?role=scanner`;
    await assert.rejects(open(u, { origin: 'http://evil.com' }));
    await assert.rejects(open(u, { origin: 'null' }));
    const ok = await open(u, { origin: `http://127.0.0.1:${s.port}` });
    for (const bad of ['not json', '123', 'null', '[]', '{"type":"scan"}', '{"type":"scan","code":{}}']) ok.send(bad);
    ok.send('x'.repeat(5000));                                  // over maxPayload: connection closed, server lives
    await sleep(300);
    assert.equal((await get(s.port, '/health')).body, 'ok');
  } finally { s.stop(); }
});

test('token is enforced when set; ping gets pong', async () => {
  const s = await start({ TOKEN: 'sekret' }); try {
    await assert.rejects(open(`ws://127.0.0.1:${s.port}/?role=listener`));
    await assert.rejects(open(`ws://127.0.0.1:${s.port}/?role=listener&token=nope`));
    const w = await open(`ws://127.0.0.1:${s.port}/?role=listener&token=sekret`), got = collect(w);
    w.send('{"type":"ping"}'); await sleep(150);
    assert.deepEqual(got, [{ type: 'pong' }]);
  } finally { s.stop(); }
});

test('second instance on same port exits with a clear error', async () => {
  const s = await start(); try {
    const p = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, WEDGE: '0', PORT: String(s.port) } });
    let err = ''; p.stderr.on('data', d => err += d);
    const code = await new Promise(r => p.on('exit', r));
    assert.equal(code, 1); assert.match(err, /already in use/);
  } finally { s.stop(); }
});
