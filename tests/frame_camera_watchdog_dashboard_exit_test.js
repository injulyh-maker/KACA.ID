const fs=require('node:fs');
const assert=require('node:assert/strict');
const app=fs.readFileSync('src/app.js','utf8');
const css=fs.readFileSync('src/neo-blue.css','utf8');
assert(app.includes("async function renderKacaMenuOnce(page){window.kacaFrameCameraWatchStop?.();window.kacaCameraWatchStop?.();"),
 'navigation must cancel stale frame camera monitor before changing DOM');
assert(app.includes("window.kacaFrameCameraWatchStop=stopFrameCameraWait;"),
 'frame page must register timer cleanup');
assert(app.includes("!mountedFramePanel?.isConnected"),
 'watchdog must detect detached frame panel, not shared #content');
assert(app.includes("frameCameraWaitStopped||!mountedFramePanel.isConnected"),
 'pending status requests must not update detached page');
assert(app.includes("if(frameCameraWaitStopped||!mountedFramePanel.isConnected||window.kacaCurrentMenu!=='capture')return;"),
 'pending reconnect requests must not update detached page');
assert(app.includes("if(!session){\n     window.kacaFrameCameraWatchStop?.();\n     void go('dashboard')"),
 'return to dashboard without backend requests before session is created');
assert(app.includes("if(session)await api('/api/session/cancel'"),
 'cancel endpoint must be invoked only for an actual session');
assert(app.includes("frameExitButton.id='kacaFrameBackDashboard'"),
 'frame screen must expose visible exit button');
assert(app.includes("frameExitButton.onclick=()=>photoExitButton.click();"),
 'visible button must use safe exit path');
assert(css.includes(".kaca-frame-back-dashboard{"), 'visible exit button style missing');
console.log('PASS: camera watcher cleanup and nonblocking dashboard escape on frame page');
