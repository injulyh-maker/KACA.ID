'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const css=fs.readFileSync('src/neo-blue.css','utf8');
const app=fs.readFileSync('src/app.js','utf8');
const html=fs.readFileSync('src/index.html','utf8');
const motion=fs.readFileSync('src/modern-ui-motion.js','utf8');
const pkg=require('../package.json');
assert.match(pkg.version,/^0\\.9\\.114(?:-build\\.\\d+)?$/);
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
// Structural parity with supplied index: two-panel editor, real filter thumbnail strip,
 // split real JPG/Live Photo preview alongside an operator share card.
 const baseCss=fs.readFileSync('src/style.css','utf8');
 assert(css.includes('REFERENCE-EXACT MODERN SESSION LAYOUT'), 'Modern must match supplied screen layout');
 assert(css.includes('grid-template-areas:"preview editor" "preview photos"'), 'Modern filter screen must have preview left and editor right');
 assert(css.includes('grid-template-columns:minmax(0,.91fr) minmax(0,1.09fr)'), 'Modern filter panel proportions must match reference');
 assert(css.includes('#flowFilterChoices .neo-reference-filter-thumb'), 'Modern filter screen must use real photo filter thumbnails');
 assert(css.includes('grid-template-columns:minmax(0,1fr) minmax(315px,1fr)'), 'Modern result must have photo-left/share-right cards');
 assert(css.includes('.neo-reference-result-heading'), 'Modern result needs reference heading');
 assert(app.includes('neo-reference-filter-thumb'), 'Actual captured photo must feed Modern filter preview tiles');
 assert(app.includes('neo-reference-result-heading'), 'Production result must render Modern header');
 assert(app.includes("overlay.classList.add('countdown-center')"), 'Shutter countdown must be centered');
 assert(!app.includes("overlay.classList.add('countdown-corner')"), 'Shutter countdown must no longer use old corner');
 assert(baseCss.includes('#countOverlay.countdown-center:not([hidden])'), 'Shutter number must be centered with transparent background');
 assert(baseCss.includes('background:transparent!important'), 'No countdown background allowed');
 assert(app.includes("$cap('#previewTimer').textContent=mm+':'+ss"), 'Separate session-duration clock must remain in top-left');
 assert(app.includes("$cap('#previewTimer').hidden=false"), 'Session-duration clock remains functional');
 assert(app.includes("await api('/api/session/finish'"), 'Original finalization remains intact');
 // 2026-12-13: customer screenshot fixes, opt-in only.
assert(css.includes('Modern-session alignment patch: three customer screenshots'), 'Modern follow-up CSS missing');
assert(css.includes('#flowTransactionPanel:not([hidden])'), 'Transaction panel centered only while visible');
assert(css.includes('transform:translate(-50%,-50%)!important'), 'Transaction panel must center against full screen');
assert(css.includes('[data-flow-step="2"] #flowTitle'), 'Frame heading must use navy transaction heading color');
assert(css.includes('.neo-text-action-row'), 'Text buttons must be in one row');
assert(css.includes('.neo-photo-action-row'), 'Retake and result next button must share photo library row');
assert(css.includes('.neo-photo-list-title'), 'Photo library must describe real captured images');
assert(css.includes('grid-template-columns:1fr 1fr!important'), 'Retake and result actions must be adjacent');
assert(app.includes("actionRow.append(openText,saveText,resetText)"), 'Existing text action elements must be moved, not recreated');
assert(app.includes('actionRow.append(retake);actionRow.appendChild(filterNextMount)'), 'Existing retake/next controls must be moved, not replaced');
assert(app.includes('photoIndex===activeSlotIndex'), 'Selected duplicate frame cells must highlight logical photo slot');
assert(app.includes('previewSlotRects[index].photoIndex'), 'Canvas click must select logical photo slot');
assert(app.includes("settings.kacaUiTheme==='modern'?'<div class=") && app.includes('neo-photo-list-title'), 'Modern must show photo list without standalone slot buttons');
assert(app.includes("settings.kacaUiTheme==='modern'&&!selectionMode&&photos.length"), 'Fixed-count Modern sessions must support slot replacement');
const unchanged110 = fs.readFileSync('src/index.html','utf8');
assert(unchanged110.includes('<body class="kaca-booting">'), 'Default must not force Modern');
// Modern-only customer screenshot regression: interactive per-slot targets and larger library.
assert(app.includes("const syncModernSlotTargets=(rects,canvas)=>"), 'Modern requires independent hit targets per visual slot');
assert(app.includes("cell.dataset.visualCell=String(visualIndex)"), 'Click areas must cover individual frame cells');
assert(app.includes("cell.dataset.slotIndex=String(logicalSlot)"), 'Slot hit area must remember logical slot');
assert(app.includes("activeSlotIndex=logicalSlot"), 'Directly clicking slot must set active logical photo slot');
assert(app.includes("syncModernSlotTargets(renderSlots,canvas)"), 'Slot hit areas must be refreshed with canvas frame geometry');
assert(app.includes("if(settings.kacaUiTheme==='modern'){activeSlotIndex=at;}"), 'Modern replacement must keep selected slot, not jump to slot one');
assert(app.includes('id="neoSelectedSlotIndicator"'), 'Photo library should show current target slot');
assert(css.includes('grid-template-rows:minmax(0,1fr) minmax(0,1fr)'), 'Reduce editor height to expand photo library');
assert(css.includes('.neo-modern-slot-targets'), 'Modern canvas slot overlay CSS required');
assert(css.includes('.neo-photo-action-row'), 'Continue and retake buttons must stay under gallery');
// Regression after build.497 screenshot: image failures may NOT hide gallery,
// Retake/Continue buttons, or leave the preview waiting indefinitely.
assert(!css.includes('.filter-photo-column:not(:has(.filter-photo-picker:not([hidden])))'), 'Do not collapse the photo panel while remote images load');
assert(!css.includes('.filter-review-layout:not(:has(.filter-photo-picker:not([hidden])))'), 'Keep the full gallery grid while images load');
assert(app.includes('const renderPhotoPicker=()=>'), 'Gallery must have independent, synchronous render');
assert(app.indexOf('renderPhotoPicker();',app.indexOf('const drawFilterReview=async')) <
       app.indexOf('await Promise.all([',app.indexOf('const drawFilterReview=async')),
       'Render real photo list before awaiting frame or filtered photo images');
assert(app.includes('hideFlowSlideLoading();\n  const galleryStatus='), 'Release loading screen after showing controls');
assert(app.includes('setTimeout(()=>done(null),6000)'), 'Unresponsive local image endpoint must not block indefinitely');
assert(app.includes("candidate?.complete&&candidate.naturalWidth>0"), 'Reuse the predecoded selected frame image');
assert(app.includes('thumb?.complete&&thumb.naturalWidth>0'), 'Frame thumbnail can rescue customer preview');
assert(css.includes('.neo-photo-action-row'), 'Real Retake and Continue controls must remain visible beneath photo list');
// Customer build.502 screenshot: every image black / broken. Keep the already
// captured media in memory and allow the Electron file origin to decode media.
const backend=fs.readFileSync('backend/camera_server.py','utf8');
assert(backend.includes("if origin == 'null'"), 'Electron media origin must be CORS-authorized');
assert(backend.includes("self.send_header('Access-Control-Allow-Private-Network', 'true')"), 'Local media PNA must work on Chromium');
assert(app.includes('const capturedPhotoCache=new Map()'), 'Captured photos need an in-memory cache');
assert(app.includes('void rememberCapturedPhoto(r.photo)'), 'Every successful shutter should immediately preserve photo media');
assert(app.includes('capturedPhotoCache.get(Number(photo.number))?.img'), 'Composed frame should draw preserved actual shot image');
assert(app.includes("src=\"\${settings.kacaUiTheme==='modern'?(capturedPhotoCache.get(Number(p.number))?.url||p.url)"), 'Modern photo list should use real capture URL/cache');
assert(app.includes('Slot \${activeSlotIndex+1} terpilih — pilih foto di bawah</strong></div>'), 'Modern current slot number must be interpolated');
assert(app.includes('const preserveChosenFrame=async frameId=>'), 'Selected frame must be cached for preview stability');
assert(app.includes('cachedChosenFrameId===settings.frameId&&cachedChosenFrameImage'), 'Composite should use cached true frame before network');
assert(app.includes('void preserveChosenFrame(chosenFrameId)'), 'Selected frame preview must be cached when user chooses it');
assert(html.includes("img-src 'self' file: data: blob:"), 'Electron CSP must permit memory-backed photo and frame image blobs');
console.log('PASS: uploaded Neo Blue visual reference integrated into Modern only, Default and production handlers preserved');
