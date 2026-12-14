// Pure helpers (unit-tested).
const sendKeysEscape = s => String(s).replace(/[+^%~(){}\[\]]/g, '{$&}');       // Windows SendKeys metacharacters
const clean = s => String(s ?? '').replace(/[^\x20-\x7E]/g, '').slice(0, 128);   // printable ASCII, max 128
const originOk = (origin, host) => { if (!origin) return true; try { return new URL(origin).host === host; } catch { return false; } };
const parseDevices = out => {
  const ls = String(out).split(/\r?\n/), h = ls.findIndex(l => /^List of devices/i.test(l.trim()));
  return ls.slice(h + 1).map(l => l.trim()).filter(l => l && !l.startsWith('*'))
    .map(l => { const [serial, ...rest] = l.split(/\s+/); return { serial, state: rest.join(' ') }; });
};
module.exports = { sendKeysEscape, clean, originOk, parseDevices };
