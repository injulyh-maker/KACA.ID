'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const app=fs.readFileSync('src/app.js','utf8');
const begin=app.indexOf('function kacaPrimaryCameraDiagnostic(st,savedId){');
const end=app.indexOf('async function kacaRestorePreferredPrimary()',begin);
assert(begin>=0&&end>begin,'diagnostics and camera health helpers must exist');
const ctx={};vm.createContext(ctx);
vm.runInContext(app.slice(begin,end),ctx);
const healthy={camera_open:true,reader_alive:true,selected:1,frames_read:4877,last_frame_age_ms:32,camera_lifecycle_busy:false};
assert.equal(ctx.kacaPrimaryCameraDiagnostic(healthy,'1').reason,'ready');
assert.equal(ctx.kacaPrimaryStreamIsHealthy(healthy,'1'),true);
assert.equal(ctx.kacaPrimaryCameraDiagnostic(healthy,'0').reason,'device_mismatch');
assert.equal(ctx.kacaPrimaryCameraDiagnostic({...healthy,reader_alive:false},'1').reason,'reader_stopped');
assert.equal(ctx.kacaPrimaryCameraDiagnostic({...healthy,last_frame_age_ms:9000},'1').reason,'stale_frame');
assert.equal(ctx.kacaPrimaryCameraDiagnostic({...healthy,camera_open:false},'1').reason,'closed');
assert(app.includes('settings.cameraDeviceId=String(preferred);'),
 'scan-selected webcam must update authoritative saved ID');
assert(app.includes("if(diagnostic.reason==='device_mismatch')"),
 'mismatch must not be treated as dead camera or native handle recovery');
assert(app.includes('[KACA_FRAME_CAMERA_PRECHECK_FAILED]'));
assert(app.includes('[KACA_PHOTO_SESSION_START_FAILED]'));
assert(app.includes('Gagal membuat sesi foto: '));
console.log('PASS: healthy camera reused, ID mismatch separated, stale reader and session failures classified');
