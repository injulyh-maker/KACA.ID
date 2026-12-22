const fs = require('node:fs');
const assert = require('node:assert/strict');

const app = fs.readFileSync('src/app.js', 'utf8');
const html = fs.readFileSync('src/index.html', 'utf8');
assert.ok(html.includes("script-src 'self' 'wasm-unsafe-eval'"), 'CSP must permit local MindAR scripts and WebAssembly without requiring external CDNs');
assert.match(html, /worker-src 'self' blob:/, 'CSP must permit MindAR compiler Web Workers created from Blob URLs');
const drive = fs.readFileSync('backend/google_drive.py', 'utf8');
const server = fs.readFileSync('backend/camera_server.py', 'utf8');
const printQueue = fs.readFileSync('backend/print_queue.py', 'utf8');

assert.match(app, /MindAR Image Compiler|MindAR Compiler/);
assert.match(app, /compileImageTargets\(\[image\]/);
assert.match(app, /window\.kaca\.publishARPhoto\(sid/);
assert.match(app, /arPublicConsent/);
assert.match(app, /id="arPhotoEnabledGeneral"/, 'AR setting must live in the General settings tab');
assert.match(app, /saveArPhotoSetting[\s\S]{0,900}await saveScopedSettings\(\)/, 'AR setting must persist through its dedicated save action');
assert.match(app, /arPublishCard[\s\S]{0,180}settings\.arPhotoEnabled===true/);
assert.doesNotMatch(app, /id="arTargetMindFile"/, 'Windows AR must not require manual .mind selection');

for (const name of ['Photos', 'Live_Photos', 'Final_Results', 'Video_Results']) {
  assert.ok(drive.includes(name), 'legacy Drive session folder missing: ' + name);
}
for (const asset of ['Foto_{number:02d}_{suffix}.jpg', 'Hasil_Frame.jpg', 'Live_Photo_Frame.mp4', 'GIF_Originals.gif']) {
  assert.ok(server.includes(asset), 'legacy session archive asset missing: ' + asset);
}
assert.ok(server.includes("('originals.gif', os.path.join(final_dir, 'GIF_Originals.gif'))"));
assert.ok(server.includes("('output_live.mp4', os.path.join(live_dir, 'Live_Photo_Frame.mp4'))"));
assert.ok(server.includes("'output_live.webm'"), 'WebM Live Photo route missing');
assert.ok(server.includes('/ar/published'), 'local AR publication callback missing');
assert.ok(server.includes('/ar-print-queue'), 'AR QR reprint endpoint missing');
assert.ok(server.includes('output_print_ar_qr.jpg'), 'AR QR print asset missing');
assert.match(app, /Cetak ulang dengan QR AR/);
assert.match(printQueue, /'auto', 'secondary', 'ar'/);
assert.match(printQueue, /kind not in \('auto', 'secondary', 'ar', 'ar_secondary'\)/);
assert.match(printQueue, /'ar_secondary'/, 'AR print queue must support the configured secondary printer');
assert.match(server, /kind='ar_secondary'/, 'AR print endpoint must enqueue secondary printer independently');
assert.match(server, /ar_secondary_print_completed/, 'AR printer acknowledgements must be isolated');

assert.match(app, /id="arDeclineButton"/, 'customer must have an explicit normal-print choice');
assert.match(app, /arPhotoEnabled===true\?'pending':'normal'/, 'AR-enabled sessions must wait for a customer consent decision');
assert.match(app, /arAutoPrintDecision!=='normal'/, 'automatic normal printing must wait until the customer declines or AR fails');
assert.match(app, /arAutoPrintDecision!=='normal'/, 'normal auto print must not duplicate a successful AR print');
assert.match(app, /\/api\/session\/\$\{sid\}\/ar-print-queue/, 'approved AR must use the isolated AR print queue');
assert.match(app, /arAutoPrintDecision==='ar'&&!settings\.additionalPrintEnabled/, 'AR manual printing must not bypass paid additional-print validation');
assert.match(app, /enqueueNormalAutoPrint/, 'declined or failed AR must fall back to normal printing');
assert.match(app, /arAutoPrintDecision==='pending'\)\{arAutoPrintDecision='normal';enqueueNormalAutoPrint/, 'leaving the result screen without consent must not strand auto print');
assert.match(app, /arConsentInput\.onchange/, 'checking consent should start AR publication automatically');
assert.match(app, /const arPublishButton=\$cap\('#arPublishButton'\)/, 'AR publish control must be resolved from the parked capture fragment');
assert.match(app, /const arDeclineButton=\$cap\('#arDeclineButton'\)/, 'normal-print choice must be resolved from the parked capture fragment');
assert.match(app, /const arStatus=\$cap\('#arPublishStatus'\)/, 'AR status must be resolved from the parked capture fragment');
assert.match(app, /const arConsentInput=\$cap\('#arPublicConsent'\)/, 'AR consent must be resolved from the parked capture fragment');
assert.doesNotMatch(app, /document\.getElementById\('ar(?:PublishButton|DeclineButton|PublishStatus|PublicConsent)'\)/, 'AR result controls are not in document until slide 5 is opened');
assert.match(app, /finishNowButton=\$cap\('#resultFinishNow'\)/, 'Selesai must be bound from the active result fragment');
const arClickStart=app.indexOf('arPublishButton.onclick=async()=>{');
const arCompileStart=app.indexOf('let imageUrl=',arClickStart);
assert.ok(arClickStart>=0&&arCompileStart>arClickStart,'AR publication handler must exist');
assert.doesNotMatch(app.slice(arClickStart,arCompileStart), /clearInterval\(resultTimer\)/, 'AR publication must not stop the result countdown');
assert.match(app, /\.\/vendor\/mind-ar\/dist\/mindar-image\.kaca\.js/, 'MindAR compiler must load from the standalone local browser bundle');
assert.doesNotMatch(app.slice(app.indexOf('const loadMindArCompiler='), app.indexOf('const bufferToBase64=')), /https:\/\//, 'MindAR compiler loading must not depend on external CDNs');
const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
assert.equal(packageJson.dependencies?.['mind-ar'], '1.2.5', 'MindAR compiler must be pinned as a production dependency');
assert.equal(packageJson.devDependencies?.esbuild, '0.24.2', 'Standalone MindAR IIFE bundler must be pinned');
assert.equal(packageJson.devDependencies?.buffer, '6.0.3', 'MindAR browser bundle must use a pinned Buffer polyfill');
assert.equal(packageJson.devDependencies?.util, '0.12.5', 'MindAR browser bundle must use a pinned util polyfill');
const copyScript = fs.readFileSync('build/copy-mindar.js', 'utf8');
assert.match(copyScript, /mindar-image\.prod\.js/);
assert.match(copyScript, /esbuild\.build/);
assert.match(copyScript, /bufferPolyfill/);
assert.match(copyScript, /utilPolyfill/);
assert.match(copyScript, /alias: \{ buffer: bufferPolyfill, util: utilPolyfill \}/);
assert.match(copyScript, /format: 'iife'/, 'MindAR ES module must be converted to a classic-script bundle for Electron file://');
assert.match(copyScript, /mindar-image\.kaca\.js/);
assert.match(copyScript, /cpSync\(source, destination, \{ recursive: true, force: true \}\)/, 'Build must copy the complete MindAR dist folder including worker chunks');
assert.match(app, /setTimeout\(\(\)=>\{script\.dataset\.kacaLoadState='timeout'/, 'MindAR local script loading must not wait forever');
assert.match(app, /melewati batas 120 detik/, 'MindAR target compilation must have a hard timeout');
assert.match(app, /!resultCountdownStarted\|\|arPublishInProgress/, 'result screen countdown must pause during AR generation and publication');
assert.match(app, /arPublishInProgress=false;arPublishButton\.disabled=false/, 'AR publishing state must always be released after completion or failure');



const cloudAgent = fs.readFileSync('cloud_control/agent.js', 'utf8');
const preload = fs.readFileSync('preload.js', 'utf8');
assert.match(app, /window\.kaca\.publishARPhoto\(sid/);
assert.doesNotMatch(app, /\/api\/session\/\$\{sid\}\/ar\/publish(?!ed)/);
assert.match(cloudAgent, /\/api\/agent\/ar\/v1\/drafts/);
assert.match(cloudAgent, /X-Booth-Id/);
assert.match(cloudAgent, /X-Booth-Key/);
assert.match(cloudAgent, /uploadCloudARAsset\(arId,'target\.jpg'/);
assert.match(cloudAgent, /uploadCloudARAsset\(arId,'target\.mind'/);
assert.match(cloudAgent, /uploadCloudARAsset\(arId,'live-photo\.webm'/);
assert.match(preload, /publishARPhoto:.*cloud:ar-publish/);
assert.doesNotMatch(cloudAgent, /googleapis\.com\/drive/);

console.log('Automatic AR target compilation, KACA Cloud publisher, and legacy Drive archive contract: OK');
