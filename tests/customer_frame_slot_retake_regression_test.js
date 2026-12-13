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
assert(app.includes('id="contentConsentEnabled"'), 'Session settings must expose photo content consent option');
assert(app.includes('data-content-consent="yes"') && app.includes('data-content-consent="no"'), 'Guest must be able to explicitly accept or reject content use');
assert(app.includes('await requestContentConsent();'), 'Consent must be collected before photo session start');
assert(app.includes('content_consent:settings.contentConsentEnabled===true?contentConsentDecision:null'), 'Consent must be included in session start request');
assert(app.includes('data-content-permission='), 'Output & Cetak must show consent status');
assert(server.includes("'content_consent_enabled':data.get('content_consent_enabled') is True"), 'Consent enabled flag must persist in session manifest');
assert(server.includes("'content_consent':(data.get('content_consent') is True)"), 'Consent decision must persist in session manifest');
assert(server.includes('google_drive.color_content_approved_session_folder'), 'Approved sessions must request blue Drive folders');

assert(app.includes("'autoStartPhotoFrame'];"), 'Auto-start flag must be scoped to an event');
assert(app.includes('id="evAutoPhotoFrame"'), 'Event editor must expose auto photo start option');
assert(app.includes('c.autoStartPhotoFrame=el(\'evAutoPhotoFrame\').checked'), 'Event editor must save the auto-start flag');
assert(app.includes('if(autoStartPhotoFrame&&chosenFrameId){await beginConfiguredPhotoSession();}'), 'Event-only free session must bypass the frame chooser');
assert(app.includes('await beginConfiguredPhotoSession();\n      return;'), 'Paid event must bypass chooser only after successful transaction');
assert(app.includes('let chosenFrameId=autoStartPhotoFrame?(availableFrames.some'), 'Auto-start must require configured active event frame');

assert(server.includes("layouts = session.get('drive_qr_positions')"), 'Backend must render multiple QR positions');
assert(server.includes('for layout in layouts[:8]:'), 'Backend must paint every configured QR placement');
assert(server.includes("'drive_qr_positions':data.get('drive_qr_positions')"), 'QR positions must persist when starting a session');
assert(server.includes("active_session['drive_qr_positions']=data.get('drive_qr_positions')[:8]"), 'QR positions must survive prepare and finish');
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
// Theme picker is visual-only: existing default remains in place until user opts in.
const page=fs.readFileSync('src/index.html','utf8');
const modernCss=fs.readFileSync('src/neo-blue.css','utf8');
assert(page.includes('<link rel="stylesheet" href="neo-blue.css">'), 'Optional theme CSS must be bundled');
assert(page.includes('<body class="kaca-booting">'), 'Default must be active at first installation');
assert(!page.includes('<body class="kaca-booting kaca-neo-blue">'), 'Do not force modern on startup');
assert(app.includes('Ubah Tema Aplikasi'), 'Appearance menu must expose theme picker');
assert(app.includes('name="kacaUiTheme" value="default"'), 'Default choice missing');
assert(app.includes('name="kacaUiTheme" value="modern"'), 'Modern choice missing');
assert(app.includes("settings.kacaUiTheme=document.querySelector("), 'Theme choice must be saved through existing settings');
assert(app.includes("document.body.classList.toggle('kaca-neo-blue',settings.kacaUiTheme==='modern')"), 'Apply theme only when selected');
assert(modernCss.includes('body.kaca-neo-blue'), 'Modern visuals must remain scoped to selected theme');
// The classic canvas is the only preview painter. HTML hotspots are click-only:
assert(!app.includes('neo-slot-live-photo'), 'Overlay image regression may obscure classic canvas preview');
assert(!app.includes('neo-slot-frame-backdrop'), 'Opaque frame backdrop regression');
assert(app.includes("const img=new Image();let complete=false; // Original preview:"), 'Backend image loads must keep the legacy local camera mode');
assert(app.includes("syncModernSlotTargets(renderSlots,canvas);"), 'Hotspots must map to rendered slot positions');
const textScopeEnd=app.indexOf(" }\n  const c=$('#filterPreviewCanvas');");
const slotTargetsDefinition=app.indexOf('const syncModernSlotTargets=(rects,canvas)=>');
const pickerDefinition=app.indexOf('const renderPhotoPicker=()=>');
assert(textScopeEnd>0 && slotTargetsDefinition>textScopeEnd && slotTargetsDefinition<pickerDefinition,
  'Slot target handler must be declared outside the optional customer text controls scope');
assert(app.includes('markPreviewTextDirty=markDirty'), 'Dragging print text still must mark the text as changed');

assert(app.includes("cell.className='neo-modern-slot-target'"), 'Each slot must be clickable');
assert(app.includes("selectedNumbers[at]=Number(n)"), 'Selected photo must update only the active logical slot');
assert(app.includes("picker.dataset.photoListKey===photoListKey"), 'Avoid cancelling pending thumbnails on redraw');
assert(app.includes('const fitFilterPreviewCanvas=()=>'), 'Preview frame must scale to available panel dimensions');
assert(app.includes("c.style.setProperty('width',displayW+'px','important')"), 'Canvas width must be bounded independently of intrinsic dimensions');
assert(app.includes("c.style.setProperty('height',displayH+'px','important')"), 'Canvas height must be bounded independently of intrinsic dimensions');
assert(app.includes('hasOpaquePhotoWindows=opaque>0'), 'Frame alpha handling must remain active');
assert(app.includes("ctx.drawImage(frameImg,(baseW-fw)/2,(baseH-fh)/2,fw,fh)"), 'Original frame must be drawn after photo slots');
assert(!app.includes('neo-slot-live-photo'), 'No separate HTML photo layer may cover the canvas');
// The user can click behind the visually locked frame, without blue selection
// markup bleeding into the printed preview or covering the wedding frame.
assert(app.includes("ctx.fillText('SLOT '+(activeSlotIndex+1)"), 'Selected slot must show a visible inset label');
assert(app.includes("ctx.strokeRect(sx+inset,sy+inset,sw-2*inset,sh-2*inset)"), 'Selected slot indicator must stay inside photo bounds');
assert(!app.includes('if(opaqueFrame)paintFrame()'), 'Opaque frame must not be painted behind photos');
const photoDraw=app.indexOf('ctx.drawImage(im,x+(w-dw)/2+transform.offsetX*w');
const overlayDraw=app.indexOf('ctx.drawImage(frameImg,(baseW-fw)/2,(baseH-fh)/2,fw,fh)');
const highlightDraw=app.indexOf("ctx.fillText('SLOT '+(activeSlotIndex+1)");
assert(photoDraw>0 && highlightDraw>photoDraw && overlayDraw>highlightDraw, 'Frame decorations must remain above photos and highlight');
assert(app.includes('hasOpaquePhotoWindows=opaque>0'), 'Only opaque templates should have cutout masking');
assert(app.includes('const inset=Math.max(3,Math.min(w,h)*.025)'), 'Preserve the slot rim around photos');
assert(app.includes('ctx.clip(\'evenodd\')'), 'Opaque template masks must exclude photo openings');
const neoLocked=modernCss.slice(modernCss.indexOf('/* Locked frame / click-through slots, 2026-12-13. */'));
assert(neoLocked.includes('pointer-events:none!important;'), 'Canvas must pass through pointer events');
assert(neoLocked.includes('z-index:2!important;'), 'Canvas must remain visually above clickable slots');
assert(neoLocked.includes('z-index:1!important;'), 'Hit map must remain below canvas');
assert(neoLocked.includes('pointer-events:auto!important;'), 'Individual slot buttons must accept pointer events');
assert(neoLocked.includes('content:none!important;'), 'No slot label may cover the frame');
assert(app.includes('const slotTransforms={}'), 'Zoom must keep independent slot state');
assert(app.includes("data-zoom-in"), 'Photo zoom popup must have zoom in');
assert(app.includes("data-zoom-out"), 'Photo zoom popup must have zoom out');
assert(app.includes("data-zoom-reset"), 'Photo zoom popup must reset to 100%');
assert(app.includes("const transform=transformForSlot(v.photoIndex)"), 'Preview must apply per-slot zoom');
assert(app.includes('slot_transforms:Object.fromEntries'), 'Render payload must transmit slot zoom');
assert(server.includes("slot_transforms=session.get('slot_transforms') or {}"), 'Print backend must read saved slot zoom');
assert(server.includes("current.get('slot_transforms')==snapshot.get('slot_transforms')"), 'Render cache must detect zoom changes');
assert(server.includes("active_session['slot_transforms']=data['slot_transforms']"), 'Final session must save slot zoom');
assert(app.includes("window.addEventListener('pointermove',moveSlotGesture"), 'Pinch and pan must survive preview redraw');
assert(app.includes('touchSlotGestures=new Map()'), 'Slot gestures must track simultaneous touch pointers');
assert(app.includes("g.start={mode:'pinch'"), 'Two touch points must activate pinch zoom');
assert(app.includes('gestureDistance(p[0],p[1])/start.distance'), 'Pinch distance must adjust zoom continuously');
assert(app.includes("g.start={mode:'pan'"), 'One-finger pan must continue after pinch');
assert(app.includes('scheduleBackgroundRender()'), 'Gesture transforms must invalidate the final image');
const packageMeta=JSON.parse(fs.readFileSync('package.json','utf8'));
assert(/^0\.9\.115(?:-build\.\d+)?$/.test(packageMeta.version),'Installer source version must be 0.9.116 or stamped build');

assert(app.includes('window.addEventListener(\'pointermove\',moveText)'), 'Text drag must survive preview redraw');
assert(app.includes('const syncPrintTextDragHandle=canvas=>'), 'Text needs its own drag target outside photo slots');
assert(app.includes('syncPrintTextDragHandle(canvas);'), 'Text drag handle must be aligned with rendered canvas');
assert(app.includes("handle.id='kacaPrintTextDragHandle'"), 'Text drag handle must be distinct from slot overlays');

// Release v0.9.114: artistic filters must be read from backend before the
// original camera thumbnail, and live UI must retain final-print parity.
assert(app.includes('const artisticPreviewCache=new Map()'), 'Artistic preview cache missing');
assert(app.includes("if(artistic){"), 'Artistic filters must bypass original photo fast path');
assert(app.includes('const filtered=await pending'), 'Pencil/cartoon pixels must come from OpenCV filter endpoint');
assert(app.includes("keypad.addEventListener('pointerup'"), 'Touch keyboard must handle direct N/R touch events');
assert(app.includes('data-word-key="'), 'Virtual QWERTY keys must retain individual key identity');
assert(app.includes('id="showResultContactSharing"'), 'General settings must offer result contact toggle');
assert(app.includes('settings.showResultContactSharing=printPinPanel.querySelector'), 'Result contact visibility must persist');
assert(app.includes('data-contact-sharing='), 'Final result must expose contact-sharing visibility state');
const modernResultsCss=modernCss.slice(modernCss.indexOf('/* v0.9.114 — results page:'));
assert(modernResultsCss.includes('grid-template-columns:repeat(2,minmax(0,1fr))'), 'Still/Live preview panes must have equal widths');
assert(modernResultsCss.includes('overflow-y:auto!important'), 'Minimized window must scroll QR/share content independently');
assert(modernResultsCss.includes('[data-contact-sharing="hidden"]'), 'WhatsApp/Email must be selectively hidden without hiding print');
assert(app.includes('picker.dataset.availablePhotoCount=String(photos.length)'), 'All captured photos must be exposed in the picker');
assert(app.includes("photos.map(p=>"), 'Picker must render every photo rather than frame-slot count');
const v116css=modernCss.slice(modernCss.indexOf('/* v0.9.116:'));
assert(v116css.includes('grid-template-columns:repeat(3,minmax(0,1fr))'), 'Photo list must display multiple rows');
assert(v116css.includes('overflow-y:auto!important'), 'The complete photo list must scroll vertically');
assert(v116css.includes('#flowTitle'), 'Frame heading style must remain readable');
console.log('PASS: all lightweight cloud-frame thumbnails preloaded, direct frame slot clicks, targeted retake, menu recovery');
