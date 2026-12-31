'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const app=fs.readFileSync('src/app.js','utf8');
const backend=fs.readFileSync('backend/camera_server.py','utf8');
assert(app.includes("page==='dashboard'&&window.kacaCurrentMenu!=='dashboard'"), 'Dashboard transition must only appear when navigating back');
assert(app.includes("kacaDashboardTransitionStart()"), 'Dashboard preparation overlay absent');
assert(app.includes("kacaDashboardPrepared()"), 'Dashboard readiness gate absent');
assert(app.includes("requestAnimationFrame(()=>requestAnimationFrame(resolve))"), 'Dashboard needs first paint before releasing overlay');
assert(app.includes("kacaDashboardTransitionFinish()"), 'Dashboard loading needs a dismissal path');
assert(app.includes("if(page==='dashboard')kacaDashboardTransitionFinish()"), 'Dashboard timeout recovery should release overlay');
assert(app.includes("const returnToDashboard=()=>"), 'Result slide exit must remain wired');
assert(app.includes("Promise.resolve(go('dashboard'))"), 'Result slide must navigate through shared dashboard transition');
assert(backend.includes('def recover_failed_local_renders_once('), 'Missing local render recovery');
assert(backend.includes('render_recovery_attempts'), 'Missing persisted recovery budget');
assert(backend.includes("manifest.get('print_still_ready')"), 'Rendered still must never be recovered twice');
assert(backend.includes('render_recovery_stop.set()'), 'Render recovery watcher must stop with backend');

const sessionSettings=app.slice(app.indexOf('async function renderSessionSettings'),app.indexOf('async function renderPriceSettings'));
assert(sessionSettings.includes("settings.sessionMode=$('input[name=\"sessionMode\"]:checked") , 'Session mode must be read from the selected radio before saving');
assert(!sessionSettings.includes("$('#sessionWhiteBgColor').value"), 'Session settings must not dereference appearance-only controls');
assert(!sessionSettings.includes("$('#sessionBlueBgColor').value"), 'Session settings must not dereference appearance-only controls');
assert(sessionSettings.includes('await saveScopedSettings()'), 'Session settings must persist through the scoped settings writer');
const appearanceSettings=app.slice(app.indexOf('async function renderAppearance'),app.indexOf('async function renderGeneralSettings'));
assert(appearanceSettings.includes("backDashboardButton.onclick=async(event)=>"), 'Appearance Back to Dashboard button must have a navigation handler');
assert(appearanceSettings.includes("await go('dashboard')"), 'Appearance Back to Dashboard must use the shared dashboard navigation');

console.log('PASS: dashboard transition, session mode persistence, appearance navigation and bounded local JPG recovery contracts');
