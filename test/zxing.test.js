// Verifies the bundled offline decoder (public/zxing.min.js) really decodes real barcode pixels.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ZX = require('../public/zxing.min.js');
const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const R = L.map(x => [...x].map(b => b === '0' ? '1' : '0').join(''));
const PAR = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const check = d => (10 - [...d].reduce((s, c, i) => s + +c * (i % 2 ? 3 : 1), 0) % 10) % 10;
function ean13Bits(d12) {
  const d = d12 + check(d12), par = PAR[+d[0]];
  return '101' + [...d.slice(1, 7)].map((c, i) => (par[i] === 'L' ? L : G)[+c]).join('') + '01010' + [...d.slice(7)].map(c => R[+c]).join('') + '101';
}
function render(bits, scale = 3, h = 80, quiet = 12) {
  const w = (bits.length + quiet * 2) * scale, px = new Uint8ClampedArray(w * h).fill(255);
  for (let i = 0; i < bits.length; i++) if (bits[i] === '1') for (let y = 0; y < h; y++) for (let x = 0; x < scale; x++) px[y * w + (quiet + i) * scale + x] = 0;
  return { px, w, h };
}
function decode({ px, w, h }) {
  const hints = new Map([[ZX.DecodeHintType.TRY_HARDER, true]]), r = new ZX.MultiFormatReader(); r.setHints(hints);
  return r.decode(new ZX.BinaryBitmap(new ZX.HybridBinarizer(new ZX.RGBLuminanceSource(px, w, h))));
}
test('bundled ZXing decodes EAN-13 at several scales', () => {
  for (const d12 of ['544900000099', '400638133393', '978020137962'])
    for (const scale of [2, 3, 5]) {
      const r = decode(render(ean13Bits(d12), scale));
      assert.equal(r.getText(), d12 + check(d12)); assert.equal(ZX.BarcodeFormat[r.getBarcodeFormat()], 'EAN_13');
    }
});
test('noisy / low-contrast image still decodes', () => {
  const img = render(ean13Bits('544900000099'), 4);
  for (let i = 0; i < img.px.length; i++) img.px[i] = Math.max(0, Math.min(255, 60 + img.px[i] * 0.5 + (Math.random() - .5) * 40));
  assert.equal(decode(img).getText(), '5449000000996');
});
test('vendored copy equals node_modules copy', { skip: !fs.existsSync(path.join(__dirname, '../node_modules/@zxing/library/umd/index.min.js')) }, () => {
  assert.ok(fs.readFileSync(path.join(__dirname, '../public/zxing.min.js')).equals(fs.readFileSync(path.join(__dirname, '../node_modules/@zxing/library/umd/index.min.js'))));
});
