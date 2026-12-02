'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const keyboard=require('../src/print_text_keyboard.js');
const s=fs.readFileSync('src/app.js','utf8');
const backend=fs.readFileSync('backend/camera_server.py','utf8');
const html=fs.readFileSync('src/index.html','utf8');
const style=fs.readFileSync('src/style.css','utf8');
const field={
  value:'',selectionStart:0,selectionEnd:0,maxLength:100,disabled:false,readOnly:false,
  setRangeText(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end);this.selectionStart=this.selectionEnd=start+text.length;},
  setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;},
  dispatchEvent(e){this.events.push(e.type);return true;},events:[]
};
assert(keyboard.edit(field,'Halo'));
assert.equal(field.value,'Halo');
assert(keyboard.edit(field,' '));
assert(keyboard.edit(field,'KACA'));
assert.equal(field.value,'Halo KACA');
assert(keyboard.edit(field,'backspace'));
assert.equal(field.value,'Halo KAC');
field.selectionStart=5;field.selectionEnd=8;
keyboard.edit(field,'Foto');
assert.equal(field.value,'Halo Foto');
keyboard.edit(field,'clear');
assert.equal(field.value,'');
assert(field.events.length>=5);
field.maxLength=4;keyboard.edit(field,'Panjang');
assert.equal(field.value,'Panj');
field.disabled=true;assert.equal(keyboard.edit(field,'X'),false);
assert(html.includes('<script src="print_text_keyboard.js"></script>'));
assert(html.indexOf('print_text_keyboard.js')<html.indexOf('app.js'));
assert(s.includes("KacaPrintTextKeyboard.install($('#kacaPrintText'))"));
assert(style.includes('.kaca-print-text-keyboard[hidden]'));
assert(backend.includes("session['output_rendered_at']=time.time_ns()"));
assert(backend.includes("'print_text_rendered':bool(manifest.get('print_text_rendered'))"));
assert(s.includes("img.dataset.renderStamp!==finalRevision"));
assert(s.includes("livePlaceholderImage.dataset.renderStamp!==finalRevision"));
assert(s.includes("payload.print_text?.text&&!finalTextVerified"));
assert(s.includes("print_text:getFinalPrintText()"));
assert(s.includes('printStatus.output_text_revision!==printStatus.print_text_revision'),'Printing must require the matching final render generation');
assert(backend.includes("session['print_text_rendered']=_paint_print_text"));
assert(backend.includes("active_session['print_text_revision']=str(time.time_ns())"));
assert(backend.includes("session['output_text_revision']=session.get('print_text_revision')"));
assert(s.includes("st.print_text_revision===st.output_text_revision"),'Result must reject an older preview image');
assert(s.includes('img.hidden=false;hideFlowSlideLoading()'), 'Show image only after correct revision loads');
assert(s.includes('r.session?.print_text?.text!==payload.print_text.text'),'Check server accepted final text');
console.log('PRINT TEXT KEYBOARD AND FINAL JPG REVISION CONTRACT: PASS');
