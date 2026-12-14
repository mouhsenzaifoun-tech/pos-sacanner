const { test } = require('node:test'), assert = require('node:assert/strict');
const { sendKeysEscape, clean, originOk, parseDevices } = require('../lib');
test('SendKeys metacharacters are escaped', () => {
  assert.equal(sendKeysEscape('A+B^C%D~E(F)G{H}I[J]'), 'A{+}B{^}C{%}D{~}E{(}F{)}G{{}H{}}I{[}J{]}');
  assert.equal(sendKeysEscape('5449000000996'), '5449000000996');
});
test('clean strips control chars and caps length', () => {
  assert.equal(clean('AB\x00C\r\n\x1d1'), 'ABC1');
  assert.equal(clean('x'.repeat(500)).length, 128);
  assert.equal(clean(null), ''); assert.equal(clean({}), '[object Object]');
});
test('originOk', () => {
  assert.ok(originOk(undefined, 'localhost:8765'));
  assert.ok(originOk('http://localhost:8765', 'localhost:8765'));
  assert.ok(!originOk('http://evil.com', 'localhost:8765'));
  assert.ok(!originOk('null', 'localhost:8765'));
  assert.ok(!originOk('http://localhost:9999', 'localhost:8765'));
});
test('parseDevices', () => {
  const out = '* daemon started successfully\nList of devices attached\nR58M1\tdevice\nemu-5554\tunauthorized\nZZ\tno permissions (user in plugdev group)\n\n';
  assert.deepEqual(parseDevices(out).map(d => d.state), ['device', 'unauthorized', 'no permissions (user in plugdev group)']);
  assert.deepEqual(parseDevices('List of devices attached\n\n'), []);
});
