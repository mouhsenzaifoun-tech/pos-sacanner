// Real end-to-end typing test: scan -> server -> xdotool -> focused Tk entry. Runs only on Linux with xdotool and an X display
// (CI: xvfb-run). Everywhere else it is skipped.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const WebSocket = require('ws');
const can = process.platform === 'linux' && process.env.DISPLAY && spawnSync('which', ['xdotool']).status === 0 && spawnSync('python3', ['-c', 'import tkinter']).status === 0;

const PY = `
import tkinter as tk, sys
out = sys.argv[1]; r = tk.Tk(); r.geometry('400x80+0+0'); e = tk.Entry(r, width=50); e.pack(); r.update()
e.focus_force(); r.update()
def done(_): open(out, 'w').write(e.get()); r.destroy()
e.bind('<Return>', done); print('ready', flush=True); r.mainloop()
`;
test('wedge types a scan (incl. special chars) into the focused window, then Enter', { skip: !can && 'needs linux + xdotool + DISPLAY + tkinter' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wedge-')), out = path.join(dir, 'out.txt');
  const py = spawn('python3', ['-c', PY, out]);
  await new Promise(r => py.stdout.once('data', r));
  await new Promise(r => setTimeout(r, 500));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port) } });
  try {
    await new Promise(r => srv.stdout.on('data', d => String(d).includes('Scanner server') && r()));
    const code = 'AB+C^D%E~(F){G}[H]$I"J\'K\\L 123';
    const w = new WebSocket(`ws://127.0.0.1:${port}/?role=scanner`); await new Promise(r => w.on('open', r));
    w.send(JSON.stringify({ type: 'scan', id: '1', code }));
    await Promise.race([new Promise(r => py.on('exit', r)), new Promise((_, rej) => setTimeout(() => rej(new Error('nothing typed in 8s')), 8000))]);
    assert.equal(fs.readFileSync(out, 'utf8'), code);
  } finally { srv.kill(); py.kill(); }
});
