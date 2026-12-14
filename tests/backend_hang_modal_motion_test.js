const assert=require('node:assert/strict');
const fs=require('node:fs');
const main=fs.readFileSync('main.js','utf8');
const app=fs.readFileSync('src/app.js','utf8');
const css=fs.readFileSync('src/style.css','utf8');
const neo=fs.readFileSync('src/neo-blue.css','utf8');
assert(main.includes("active.session_active===true || active.photo_active===true || active.video_active===true"),
  'self-heal must use backend actual session_active keys');
assert(!main.includes('if(active.active)'),
  'legacy incorrect active key could cause restart during customer session');
assert(main.includes("const responsive=!!(identityOk&&camera&&typeof camera.camera_open==='boolean')"),
  'health must inspect cheap status response');
const healthCheck=main.slice(main.indexOf('async function selfHealCheck('),main.indexOf("ipcMain.handle('camera:self-heal-status'"));
assert(!healthCheck.includes("localJson('/api/frames'"),'health watchdog must not poll full frame library');
assert(healthCheck.includes("localJson('/api/print-queue'"),'printing safety gate must remain');
assert(healthCheck.includes("localJson('/api/session/active'"),'active session safety gate must remain');
assert(app.includes("function kacaNonBlockingNotice(message)"),'asynchronous errors should not block PIN modal');
assert(!app.includes("}catch(e){alert(e.message);}});"),'transaction errors should not be native blocking dialogs');
for(const key of ['kacaModalBackdropEnter','kacaModalPanelEnter','admin-pin-overlay','session-pin-overlay','kaca-confirm-overlay','prefers-reduced-motion:reduce']){
 assert(css.includes(key),'modal transition or accessibility fallback missing: '+key);
}
assert(!app.includes("frameExitButton.id='kacaFrameBackDashboard'"),'extra large return button must be removed');
assert(!neo.includes('.kaca-frame-back-dashboard{'),'extra large button styling must be removed');
assert(app.includes("photoExitButton.classList.add('kaca-operator-session-exit')"),'original compact exit preserved');
console.log('PASS: watchdog session safety, lightweight health, original exit, smooth modals');
