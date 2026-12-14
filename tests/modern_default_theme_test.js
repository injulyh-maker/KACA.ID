const fs=require('node:fs');
const assert=require('node:assert/strict');
const main=fs.readFileSync('main.js','utf8');
const renderer=fs.readFileSync('src/app.js','utf8');
const start=main.indexOf('function readSettings(){');
const end=main.indexOf('\nfunction writeSettings(',start);
assert(start>=0&&end>start,'readSettings implementation required');
const source=main.slice(start,end);
assert(source.includes("return {kacaUiTheme:'modern'};"),'fresh installs must default to Modern');
assert(source.indexOf("return value;")<source.indexOf("return {kacaUiTheme:'modern'};"),
  'existing settings must take priority over fresh defaults');
assert(renderer.includes("settings.kacaUiTheme==='modern'"),
  'Modern theme must remain renderable');
assert(renderer.includes("value==='modern'?'modern':'default'"),
  'user must retain the option to switch back to Default');
assert(renderer.includes('applyAppTheme();'),'theme must apply on startup');
console.log('PASS: Modern factory default, saved choices preserved, theme toggle retained');
