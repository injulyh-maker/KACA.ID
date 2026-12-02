'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('src/app.js','utf8');
const photoMarkup='<img id="resultFrameImage" src=';
assert(source.includes(photoMarkup),'The result JPG must have a non-hidden initial src');
assert(!source.includes('<img id="resultFrameImage" hidden'),'Result JPG cannot start hidden');
const start=source.indexOf("const img=$cap('#resultFrameImage');");
const end=source.indexOf('// v0.9.66: media-state orchestration',start);
assert(start>0 && end>start,'Result photo controller absent');
const controller=source.slice(start,end);
assert(!controller.includes('if(!finalTextVerified)return'),'Text warning must not blank picture');
function run(st, expectedText, options={}){
  let requests=[],loads=0;
  const photo={
    hidden:true,dataset:{},
    set src(url){requests.push(url);this._src=url;if(options.failImage){this.onerror?.();}else{loads++;this.onload?.();}},
    get src(){return this._src;}
  };
  const placeholder={hidden:true,dataset:{},set src(url){this._src=url;},get src(){return this._src;}};
  const warning={hidden:true,textContent:''};
  const cap=key=>({
    '#resultFrameImage':photo,'#resultLivePlaceholder':placeholder,
    '#resultRenderStatus':warning,'#shareNotice':{textContent:''}
  })[key]||null;
  let closed=0;
  const env={
    $cap:cap,st,payload:{print_text:expectedText?{text:expectedText}:null},
    base:'http://127.0.0.1:8765/api/session/test',
    hideFlowSlideLoading(){closed++;},
    console:{warn(){}},Date,encodeURIComponent
  };
  vm.runInNewContext(controller,env);
  return {photo,placeholder,warning,requests,loads,closed};
}
const ready={still_ready:true,output_rendered_at:123,
  render_status:'processing',print_text_expected:true,print_text_rendered:false,
  print_text_revision:'new',output_text_revision:'old',print_qr_ready:false};
let caseA=run(ready,'Teks pelanggan');
assert.equal(caseA.photo.hidden,false,'JPG must be shown even when text is unverified');
assert.equal(caseA.loads,1);
assert(caseA.photo.src.includes('output.jpg?render=123'));
assert.equal(caseA.warning.hidden,false,'Customer must see print safety warning');
assert(caseA.placeholder.src.includes('output.jpg?render=123'),'Live placeholder gets separate photo');
let caseB=run({...ready,output_rendered_at:null},'Teks pelanggan');
assert.equal(caseB.photo.hidden,false,'Legacy still-ready JPG must also display');
assert(caseB.photo.src.includes('output.jpg?render=legacy-ready'));
let caseC=run({...ready,print_text_rendered:true,output_text_revision:'new'},'Teks pelanggan');
assert.equal(caseC.warning.hidden,true,'Verified text must not show warning');
let caseD=run({...ready,still_ready:false},'Teks pelanggan');
assert.equal(caseD.requests.length,0,'Still readiness controls retries, not text verification');
const qrCase=run({...ready,print_qr_ready:true},'Teks pelanggan');
assert(!qrCase.requests.some(url=>url.includes('output-print-qr.jpg')),'Unverified text must not load printable QR');
console.log('RESULT FRAME VISIBLE WITH TEXT PENDING / LEGACY / QR GATE: PASS');
