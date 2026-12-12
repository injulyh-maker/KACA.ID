'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const css=fs.readFileSync('src/neo-blue.css','utf8');
const app=fs.readFileSync('src/app.js','utf8');
const html=fs.readFileSync('src/index.html','utf8');
const motion=fs.readFileSync('src/modern-ui-motion.js','utf8');
const pkg=require('../package.json');
assert.strictEqual(pkg.version,'0.9.111');
assert(html.includes('href="neo-blue.css"'));
assert(html.includes('src="modern-ui-motion.js"'));
assert(html.includes('<body class="kaca-booting">'),'Default must remain the unmodified startup choice');
assert(app.includes('name="kacaUiTheme" value="default"'));
assert(app.includes('name="kacaUiTheme" value="modern"'));
assert(app.includes("classList.toggle('kaca-neo-blue',settings.kacaUiTheme==='modern')"));
assert(css.includes('USER-SUPPLIED NEO BLUE TEMPLATE'));
for(const color of ['#071a3b','#1364fa','#37c8ff','#f0f6ff']) assert(css.includes(color),'Missing source palette '+color);
for(const selector of [
  '.transaction-method-panel','.transaction-method-choice','.flow-frame-panel',
  '.flow-frame-choice','.capture-preview','.filter-review-panel','.filter-choice',
  '.result-card-final','.result-preview-stage-split','.drive-qr-card'
]) assert(css.includes(selector),'Missing source-inspired view '+selector);
assert(css.includes('body.kaca-neo-blue.photo-session-mode'),'Source theme must be opt-in');
assert(css.includes('@media(prefers-reduced-motion:reduce)'));
assert(!html.includes('demo-photo.jpg'),'Never substitute customer photos with demo');
assert(!html.includes('qr-grid'),'Never substitute actual QR with pseudo QR');
assert(motion.includes("document.body.classList.contains('kaca-neo-blue')"));
assert(motion.includes("document.addEventListener('pointerdown'"));
assert(motion.includes('passive:true'));
assert(!motion.includes('preventDefault('),'Animation cannot cancel production clicks');
assert(!motion.includes('stopPropagation('),'Animation cannot stop production handlers');
assert(!motion.includes('fetch('),'Motion layer cannot make backend calls');
assert(app.includes("await api('/api/session/start'"));
assert(app.includes("await api('/api/session/finish'"));
console.log('PASS: uploaded Neo Blue visual reference integrated into Modern only, Default and production handlers preserved');
