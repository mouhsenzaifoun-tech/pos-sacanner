// Sets up the USB tunnel to the phone and opens the scanner page. Explains each failure instead of failing silently.
const { execFileSync } = require('child_process');
const { parseDevices } = require('../lib');
const PORT = process.env.PORT || '8765';
const die = m => { console.error('✗ ' + m); process.exit(1); };
const adb = (args, o = {}) => execFileSync('adb', args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'], ...o });

try { adb(['version']); } catch { die('adb not found. Install Android platform-tools and add it to PATH.'); }
const devs = parseDevices(adb(['devices']));
const ready = devs.filter(d => d.state === 'device');
if (!devs.length) die('No phone detected. Use a data-capable USB-C cable, enable USB debugging, set USB mode to File transfer.');
if (!ready.length) die(`Phone found but state is "${devs[0].state}". ` + (devs[0].state === 'unauthorized' ? 'Unlock the phone and accept the "Allow USB debugging" prompt.' : 'Replug the cable / restart adb: adb kill-server.'));
let serial = process.env.ANDROID_SERIAL;
if (!serial) { if (ready.length > 1) die('Several phones connected: set ANDROID_SERIAL to one of ' + ready.map(d => d.serial).join(', ')); serial = ready[0].serial; }

fetch(`http://127.0.0.1:${PORT}/health`).then(r => r.text()).catch(() => null).then(h => {
  if (h !== 'ok') console.warn(`! Server not reachable on port ${PORT}. Start it first: npm start`);
  adb(['-s', serial, 'reverse', `tcp:${PORT}`, `tcp:${PORT}`]);
  console.log(`✓ USB tunnel up (phone localhost:${PORT} → PC localhost:${PORT})`);
  const url = `http://localhost:${PORT}`, base = ['-s', serial, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url];
  try { adb([...base, '-p', 'com.android.chrome']); } catch { try { adb(base); } catch (e) { die('Could not open the browser on the phone; open ' + url + ' manually.'); } }
  console.log('✓ Opened ' + url + ' on the phone. Allow the camera, then tap the screen once (enables beep/vibrate).');
});
