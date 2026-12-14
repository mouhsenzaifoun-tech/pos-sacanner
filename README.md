# USB-C Phone Barcode Scanner

Phone camera scans, the PC receives the code over the USB-C cable. No app install on the phone.

## Quick start (Android)
1. PC: install Node 18+ and Android platform-tools (`adb`), then `npm ci`.
2. Phone: Settings > About > tap Build number 7x > Developer options > enable **USB debugging**.
3. Plug in USB-C (use a data cable, not charge-only). Accept the "Allow USB debugging" prompt. `npm run check` must show `device`.
4. `npm start` (leave running), then in a second terminal `npm run usb`. Chrome opens on the phone at http://localhost:8765. Allow camera.
5. Click into any field on the PC (POS search box, Excel...) and scan. The code is typed + Enter.

## Output modes
- **Keyboard wedge (default):** types into the focused PC window. `ENTER=0` to skip Enter, `WEDGE=0` to disable.
- **WebSocket relay (best for your own app):** connect to `ws://127.0.0.1:8765/?role=listener`, receive `{type:"scan",code,format,ts}`. No focus problems, no keystroke issues.
- Env: `PORT`, `BIND` (default 127.0.0.1), `TOKEN` (shared secret, pass `?token=` on listener).

## USB-C options compared
| Method | Works on | Pros | Problems |
|---|---|---|---|
| **adb reverse + web page (this project)** | Android | True wired, no install, localhost = camera allowed, works offline | Needs USB debugging on; adb on PC; re-run `npm run usb` after replug |
| USB tethering + page over LAN IP | Android | No adb | Chrome blocks camera on non-HTTPS non-localhost IPs; needs HTTPS cert or a chrome://flags insecure-origin exception |
| Phone as USB HID keyboard | Android (root/custom kernel) | Looks like a real scanner | Not supported on stock phones; iPhone impossible |
| Wi-Fi/Bluetooth apps (Barcode to PC etc.) | Android, iPhone | Easy, iPhone OK | Not USB; network/firewall/pairing issues |
| Dedicated USB scanner on phone via OTG | Android | Fast, reliable | Opposite direction (scanner into phone) |
| iPhone over USB | iOS | - | No adb, no HID gadget. Use Wi-Fi/Bluetooth instead |

## Known problems and fixes
- **Charge-only cable / no `device` in adb:** swap cable; set USB mode to File transfer; install OEM driver on Windows (Google USB driver).
- **"unauthorized":** unplug, revoke USB debugging authorizations, replug, accept prompt.
- **Camera denied / blank:** Chrome > site settings for localhost > allow camera. Other app using camera blocks it.
- **Page cannot connect after replug:** `adb reverse` is dropped on disconnect; rerun `npm run usb` (it now tells you exactly what is wrong: no adb, no device, unauthorized, several phones -> set `ANDROID_SERIAL`).
- **Phone locks/sleeps:** page requests a screen wake lock; also set Developer options > Stay awake (while charging).
- **Chrome backgrounded:** scanning stops (browser limit). Keep it in front; scans made while the PC link is down are queued (200 max) and sent on reconnect, with acks to avoid loss.
- **Slow/failed reads:** use torch, hold 15-30 cm away, avoid glare. Uses native BarcodeDetector when present, ZXing (bundled offline) otherwise; ZXing is slower and weaker on damaged codes. Camera scanning is never as good as a laser/imager.
- **Wedge types into wrong window:** focus can change between scan and typing. Use WebSocket mode for apps you control.
- **Wedge special characters / layouts:** Windows SendKeys escapes `+^%~(){}[]`; non-US keyboard layouts can produce wrong characters. Linux needs `xdotool` (X11 only, not Wayland). macOS needs Accessibility permission for the terminal.
- **Windows apps running as admin** ignore keystrokes from a non-admin Node process; run both elevated or use WebSocket mode.
- **Security:** binds to 127.0.0.1 only; WebSocket origin check blocks other web pages; codes are sanitized (printable ASCII, 128 chars). If you set `BIND=0.0.0.0`, also set `TOKEN`.
- **Barcode data limits:** printable ASCII only; GS1 group-separator/FNC1 control chars are stripped.
- **Throughput:** about 2-6 scans/s with 1.5 s same-code cooldown (change `COOLDOWN` in index.html for quantity-by-rescan workflows).

## Development, tests and CI
`npm test` runs 12+ automated tests: helpers, the server (origin/token checks, malformed input, retries, duplicate suppression,
path traversal, port-in-use), the bundled ZXing decoder on generated EAN-13 images (incl. noisy ones), and on Linux a real
keyboard-wedge typing test (xdotool into a focused window). GitHub Actions (`.github/workflows/ci.yml`) runs it on
Ubuntu/Windows/macOS x Node 18/20/22 plus the Xvfb typing job. Pushing a tag like `v1.1.0` builds a release zip.

Bugs found and fixed by this process: server crash on a `null`/malformed Origin header; request hanging forever on `/%00`;
adb output parsing when `* daemon started` precedes the device list; duplicate typing when an ack is lost (ids are now
deduplicated); half-open USB connections never detected (app-level ping/pong with 6 s watchdog); silent beep/vibrate
(Chrome needs one tap); slow ZXing fallback on 1080p frames (downscaled to 1280 px).

## Not verifiable without hardware
Real phone cameras and focus behaviour, native `BarcodeDetector` on your Chrome version, the Windows (SendKeys/PowerShell)
and macOS (osascript + Accessibility permission) typing paths. Windows/macOS run the unit and server tests in CI but not a
typing test. Please try one scan on each OS you need; use WebSocket mode if typing misbehaves.
