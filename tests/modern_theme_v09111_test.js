'use strict';
// UI-only smoke contract: the original renderer handlers and backend remain authoritative.
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(p,'utf8');
const app=read('src/app.js');
const html=read('src/index.html');
const css=read('src/neo-blue.css');
const pkg=require('../package.json');
assert.match(pkg.version,/^0\\.9\\.114(?:-build\\.\\d+)?$/,'The source version must be v0.9.114 or stamped build');
assert(html.includes('<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="neo-blue.css">'));
assert(html.includes('<body class="kaca-booting">'),'Original Default theme must remain the startup selection');
assert(!html.includes('<body class="kaca-booting kaca-neo-blue">'));
assert(app.includes('name="kacaUiTheme" value="default"'));
assert(app.includes('name="kacaUiTheme" value="modern"'));
assert(app.includes("document.body.classList.toggle('kaca-neo-blue',settings.kacaUiTheme==='modern')"));
assert(app.includes('settings.kacaUiTheme=document.querySelector('),'Theme preference must persist');
assert(css.includes('v0.9.111 · NEO BLUE CUSTOMER SESSION'));
for(const selector of [
  '.transaction-method-panel','.transaction-method-choice','.flow-frame-panel',
  '.flow-frame-choice','[data-flow-step="3"]','[data-flow-step="4"]',
  '[data-flow-step="5"]','.filter-choice','.drive-qr-card','#printSession'
])assert(css.includes(selector),'Modern customer UI missing '+selector);
assert(css.includes('@media(prefers-reduced-motion:reduce)'));
assert(css.includes('body.kaca-neo-blue.photo-session-mode'),'Session changes must be opt-in');
assert(app.includes("await beginConfiguredPhotoSession()"),'The actual frame start handler must remain available');
assert(app.includes("await api('/api/session/finish'"),'Backend finalization must remain available');
assert(app.includes("await api('/api/session/start'"),'Backend session start must remain available');
console.log('PASS v0.9.111 optional Modern customer theme (voucher/frame/capture/filter/result) with Default preserved');
