'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const app=fs.readFileSync('src/app.js','utf8');
const server=fs.readFileSync('backend/camera_server.py','utf8');
const workflow=fs.readFileSync('.github/workflows/build-windows-installer.yml','utf8');
// Regression: 21 cloud frames must not block customer entry; only selected frame is checked.
assert(app.includes("loading=\"lazy\" decoding=\"async\" data-src="));
assert(app.includes('IntersectionObserver'));
assert(app.includes('/thumbnail.jpg'), 'Frame cards must use thumbnail endpoint');
assert(server.includes('FRAME_THUMBNAIL_DECODE_LOCK'), 'Frame decode must be memory bounded');
assert(server.includes('img.thumbnail((230,380)'), 'Frame preview must be downscaled');
assert(app.includes('const current=activeFrameList.find(f=>f.id===chosenFrameId)'));
assert(!app.includes('await Promise.all(Array.from({length:Math.min(4,activeFrameList.length)}'));
assert(app.includes('return {ok:true,missing:ok?[]:[String(current.id)]}'));
assert(app.includes("if(!chosen || !(await checkFrameImage(chosen)))"));
// Regression: each photo should fill only its chosen slot, never duplicate into others.
assert(app.includes('selectedNumbers=Array(target()).fill(null)'));
assert(app.includes('selectedNumbers[at]=Number(n)'));
assert(app.includes('const v=renderSlots[i],im=images[v.photoIndex]'));
assert(!app.includes('images[Math.min(v.photoIndex,images.length-1)]'));
assert(app.includes('data-choose-slot='));
assert(app.includes("selectedNumbers.every(n=>Number.isInteger(n)&&n>0)"));
assert(app.includes('retakePending&&mode===\'timed\''));
// Regression: targeted retake must survive filter stage and permit one new capture.
assert(app.includes('photo_number:photoNumber'));
assert(server.includes("requested_number=data.get('photo_number')"));
assert(server.includes("matched=next((i for i,item in enumerate(photos)"));
assert(server.includes("active_session['capture_open']=True"));
// Menu recovery is renderer-only; no application restart.
assert(app.includes('async function recoverKacaMenu()'));
assert(app.includes('window.location.reload()'));
assert(workflow.includes('camera_recovery_customer_flow_test.js'));
console.log('PASS: 21-frame lazy gallery, selected frame validation, slot replacement, targeted retake, menu renderer recovery');
