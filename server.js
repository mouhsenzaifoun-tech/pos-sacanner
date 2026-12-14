// PC receiver: serves the scanner page, accepts scans over WebSocket,
// types them as keyboard input (wedge) and/or relays them to listeners (e.g. a POS app).
const http = require('http'), fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const { sendKeysEscape, clean, originOk } = require('./lib');

const PORT = +process.env.PORT || 8765;
const BIND = process.env.BIND || '127.0.0.1';      // 0.0.0.0 only if you need LAN/tethering (then set TOKEN)
const WEDGE = process.env.WEDGE !== '0';           // type scans as keystrokes
const ENTER = process.env.ENTER !== '0';           // press Enter after each scan
const TOKEN = process.env.TOKEN || '';             // optional shared secret (?token=...)
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript' };

const server = http.createServer((req, res) => {
  let pathname; try { pathname = new URL(req.url, 'http://x').pathname; } catch { res.writeHead(400); return res.end(); }
  if (pathname === '/health') return res.end('ok');
  let file; try { file = path.normalize(path.join(PUB, decodeURIComponent(pathname === '/' ? '/index.html' : pathname))); }
  catch { res.writeHead(400); return res.end(); }
  if (file.includes('\0') || !file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  try { fs.readFile(file, (e, data) => {
    if (e) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  }); } catch { res.writeHead(400); res.end(); }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});
  let url; try { url = new URL(req.url, 'http://x'); } catch { return socket.destroy(); }
  const role = url.searchParams.get('role') === 'listener' ? 'listener' : 'scanner';
  // Browser pages must come from our own origin; blocks random web pages talking to localhost.
  if (!originOk(req.headers.origin, req.headers.host)) return socket.destroy();
  if (TOKEN && url.searchParams.get('token') !== TOKEN) return socket.destroy();
  wss.handleUpgrade(req, socket, head, ws => { ws.role = role; wss.emit('connection', ws); });
});

let last = { code: '', t: 0 };
const seen = new Map();                                            // scan ids already processed (retry safety)
function dupId(id) {
  const now = Date.now(); for (const [k, t] of seen) if (now - t > 60000) seen.delete(k);
  if (id == null) return false; id = String(id).slice(0, 64);
  if (seen.has(id)) return true; seen.set(id, now); return false;
}

wss.on('connection', ws => {
  ws.isAlive = true; ws.on('pong', () => (ws.isAlive = true)); ws.on('error', () => {});
  console.log(`[+] ${ws.role} connected (${wss.clients.size} total)`);
  ws.on('close', () => console.log(`[-] ${ws.role} disconnected`));
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ping') return ws.send('{"type":"pong"}');
    if (ws.role !== 'scanner' || m.type !== 'scan') return;
    const code = clean(m.code); if (!code) return;
    ws.send(JSON.stringify({ type: 'ack', id: m.id }));            // ack first, so the phone can clear its queue
    if (dupId(m.id)) return;                                       // phone retried after a lost ack
    const now = Date.now();
    if (code === last.code && now - last.t < 800) return;          // drop duplicate bursts
    last = { code, t: now };
    console.log('scan:', code, m.format || '');
    for (const c of wss.clients)
      if (c.role === 'listener' && c.readyState === 1) c.send(JSON.stringify({ type: 'scan', code, format: m.format, ts: now }));
    if (WEDGE) typeText(code);
  });
});
setInterval(() => wss.clients.forEach(ws => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); }), 10000).unref();

// Typing is serialized (scans never interleave) and bounded (a flood can't spawn unlimited processes).
let chain = Promise.resolve(), queued = 0, warned = false;
function typeText(code) {
  if (queued >= 100) return console.error('typing queue full, scan dropped');
  if (process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland' && !warned) { warned = true; console.warn('Wayland: xdotool cannot type into native Wayland apps; use WebSocket mode.'); }
  queued++;
  chain = chain.then(() => new Promise(r => {
    let p;
    if (process.platform === 'win32') {
      const keys = sendKeysEscape(code) + (ENTER ? '{ENTER}' : '');
      p = spawn('powershell', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait($env:SCAN_KEYS)'], { env: { ...process.env, SCAN_KEYS: keys } });
    } else if (process.platform === 'darwin') {
      p = spawn('osascript', ['-e', 'on run a', '-e', 'tell application "System Events" to keystroke (item 1 of a)',
        ...(ENTER ? ['-e', 'tell application "System Events" to key code 36'] : []), '-e', 'end run', code]);
    } else {
      p = spawn('sh', ['-c', 'xdotool type --clearmodifiers --delay 1 -- "$SCAN"' + (ENTER ? ' && xdotool key Return' : '')], { env: { ...process.env, SCAN: code } });
    }
    p.on('error', e => { console.error('typing failed:', e.message); r(); });
    p.on('close', c => { if (c) console.error('typing exited with code', c); r(); });
  })).then(() => { queued--; });
}

server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use (another instance running? set PORT=...)` : e.message); process.exit(1); });
process.on('uncaughtException', e => console.error('uncaught:', e));
server.listen(PORT, BIND, () => console.log(`Scanner server on http://${BIND}:${PORT}  (wedge ${WEDGE ? 'ON' : 'OFF'})\nNow run: npm run usb`));
