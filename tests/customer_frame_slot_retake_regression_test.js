'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const app=fs.readFileSync('src/app.js','utf8');
const server=fs.readFileSync('backend/camera_server.py','utf8');
const workflow=fs.readFileSync('.github/workflows/build-windows-installer.yml','utf8');
const css=fs.readFileSync('src/style.css','utf8');
// Regression: prepare all small cloud-frame thumbnails before entering the frame chooser, never decode full-size templates at once.
assert(app.includes("loading=\"lazy\" decoding=\"async\" data-src="));
assert(app.includes('const loadThumbCard=(img)=>new Promise(resolve=>')); 
assert(app.includes('await Promise.all(Array.from({length:Math.min(3,frameImageCards.length)}'));
assert(app.includes('updateFrameLoading(done,frameImageCards.length'));
assert(app.includes("img.loading='eager'"), 'All thumbnail cards must finish loading before frame selection');
assert(app.includes('if(img.complete&&img.naturalWidth>0){resolve(true);return;}'), 'Already-loaded thumbnails must be reused across flow steps');
assert(app.includes('img.dataset.frameSource=url'), 'Failed cards must remain retryable');
assert(app.includes("img.onload=()=>"), 'Card load readiness required');
assert(app.includes('photoIndex:Number.isInteger(Number(v.photo_index))?Number(v.photo_index):i'), 'Visual duplicate slots must preserve configured photo sources');
assert(app.includes('photo_index:Number.isInteger(Number(v.photo_index))?Number(v.photo_index):i'), 'Printed composition must preserve configured duplicate sources');
assert(app.includes('drive_qr_positions:settings.driveQrPositions?.[settings.frameId]||[]'), 'Repeatable QR positions must reach render payload');
assert(app.includes('duplicateDriveQr'), 'QR duplication UI missing');
assert(app.includes('previewSlotRects.findIndex('), 'Canvas must allow direct slot clicks');
assert(app.includes('/thumbnail.jpg'), 'Frame cards must use thumbnail endpoint');
assert(server.includes('FRAME_THUMBNAIL_DECODE_LOCK'), 'Frame decode must be memory bounded');
assert(server.includes("cache_dir=os.path.join(FRAMES_DIR,'.thumbnail-cache')"), 'Generated thumbnails must be cached on disk');
assert(server.includes('source_mtime=os.stat(fp).st_mtime_ns'), 'Updated templates must invalidate cached thumbnails');
assert(server.includes('img.thumbnail((230,380)'), 'Frame preview must be downscaled');
assert(app.includes('const chosen=activeFrameList.find(f=>f.id===chosenFrameId)'));
assert(!app.includes('await Promise.all(Array.from({length:Math.min(4,activeFrameList.length)}'));
assert(app.includes('return {ok:true,missing:failed}'));
assert(app.includes("if(!chosen || !(await checkFrameImage(chosen)))"));
// Regression: each photo should fill only its chosen slot, never duplicate into others.
assert(app.includes('selectedNumbers=Array(target()).fill(null)'));
assert(app.includes('selectedNumbers[at]=Number(n)'));
assert(app.includes('const v=renderSlots[i],im=images[v.photoIndex]'));
assert(!app.includes('images[Math.min(v.photoIndex,images.length-1)]'));
assert(app.includes('data-choose-slot='));
assert(app.includes("selectedNumbers.every(n=>Number.isInteger(n)&&n>0)"));
assert(app.includes('retakePending&&mode===\'timed\''));
assert(app.includes('retakeSavedSlots=selectedNumbers.map('), 'Non-retaken slots must survive one replacement capture');
assert(app.includes('const getFinalPrintText=()=>'), 'Text must be collected from real form fields');
assert(app.includes("const value=field?field.value:printText.text"), 'Final text must use the current input value');
assert(app.includes("const payload=buildRenderPayload();"), 'Final payload must reuse preview composition rules');
assert(app.includes("'/api/session/finish',{method:'POST',body:JSON.stringify(payload)"), 'Finalize must send shared payload');
assert(server.includes("session['print_text_rendered']=_paint_print_text"), 'Backend must track actual text paint result');
assert(server.includes("raise RuntimeError('Teks pada frame gagal digambar:"), 'Text paint errors must be surfaced rather than silently swallowed');

// Regression: targeted retake must survive filter stage and permit one new capture.
assert(app.includes('photo_number:photoNumber'));
assert(server.includes("requested_number=data.get('photo_number')"));
assert(server.includes("matched=next((i for i,item in enumerate(photos)"));
assert(server.includes("active_session['capture_open']=True"));
// Menu recovery is renderer-only; no application restart.
assert(app.includes('async function recoverKacaMenu()'));
assert(app.includes('window.location.reload()'));
assert(css.includes('body.dashboard-mode .main{'), 'Dashboard fullscreen reset missing');
assert(css.includes('display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;'), 'Slot selector buttons must remain visible');
assert(css.includes('.transaction-voucher-mark{'), 'Voucher decoration reset missing');
assert(css.includes('body.photo-session-mode #flowFilterPanel #kacaPrintTextTools'), 'Text input hit target styling missing');
assert(workflow.includes('camera_recovery_customer_flow_test.js'));
console.log('PASS: all lightweight cloud-frame thumbnails preloaded, direct frame slot clicks, targeted retake, menu recovery');
