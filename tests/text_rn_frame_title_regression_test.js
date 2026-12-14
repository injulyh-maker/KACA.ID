const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('src/app.js','utf8');
const css = fs.readFileSync('src/neo-blue.css','utf8');

// Both "Gunakan Kata" and preview updates must remove only line breaks.
// Old /[\\\\r\\\\n]/g consumed the letters r and n in ordinary words.
const applyMatch = source.match(/textEntry\.value=modalInput\.value\.replace\((\/\[[^\]]+\]\/g),' '\)/);
const previewMatch = source.match(/text: textEntry\.value\.replace\((\/\[[^\]]+\]\/g),' '\)/)
  || source.match(/text:textEntry\.value\.replace\((\/\[[^\]]+\]\/g),' '\)/);
assert(applyMatch, 'Gunakan Kata sanitation missing');
assert(previewMatch, 'Preview sanitation missing');
for (const expression of [applyMatch[1],previewMatch[1]]) {
  const sanitizer = new Function('value', 'return value.replace(' + expression + ", ' ').slice(0,100)");
  assert.equal(sanitizer('kuntulr'), 'kuntulr');
  assert.equal(sanitizer('N R n r'), 'N R n r');
  assert.equal(sanitizer('Pernikahan Rina dan Randi'), 'Pernikahan Rina dan Randi');
  assert.equal(sanitizer('baris\nbaru\rakhir'), 'baris baru akhir');
}
assert(css.includes('data-flow-step="2"] .photo-flow-head h2'));
assert(css.includes('color:#0b1e48!important'));
console.log('PASS: r/n retained after Gunakan Kata, preview, and frame heading dark');
