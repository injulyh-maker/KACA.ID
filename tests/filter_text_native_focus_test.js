'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const main=fs.readFileSync('main.js','utf8');
const preload=fs.readFileSync('preload.js','utf8');
const ui=fs.readFileSync('src/app.js','utf8');
assert(main.includes("ipcMain.handle('window:focus-text-entry'"),'Need acknowledged native focus');
assert(preload.includes("ipcRenderer.invoke('window:focus-text-entry')"),'Must await IPC');
assert(!preload.includes("ipcRenderer.send('window:focus-text-entry')"),'Old fire-and-forget native focus present');
const from=ui.indexOf('  let printFocusRequest=0;');
const to=ui.indexOf('  const updateText=()=>',from);
assert(from>0&&to>from,'Filter text focus controller absent');
const code=ui.slice(from,to);
assert(!code.includes('preventDefault'),'Do not suppress native keyboard activation');
assert(!code.includes('},{capture:true})'),'Parent pointer handler must not capture and swallow native input events');
assert(!code.includes("addEventListener('focus'"),'Focus event may not re-request focus');
let resolveNative;
let focusCalls=0;
let printElement={
 id:'kacaPrintText',isConnected:true,disabled:false,readOnly:false,
 focus(){focusCalls++;context.document.activeElement=this;},
 closest(){return this}
};
let nativeCalls=0,pointerHandler,clickHandler;
const root={};
const textControls={addEventListener(type,cb){if(type==='pointerdown')pointerHandler=cb;else if(type==='click')clickHandler=cb;}};
const context={
 root,flowStep:4,document:{activeElement:null},
 window:{kaca:{focusTextEntry(){nativeCalls++;return new Promise(resolve=>{resolveNative=resolve;});}}},
 $:sel=>sel==='#kacaPrintText'?printElement:sel==='#content'?root:null,
 textControls,console:{warn(){}},
 requestAnimationFrame(fn){fn();}
};
vm.runInNewContext(code,context);
(async()=>{
 pointerHandler({target:printElement,stopPropagation(){}});
 assert.equal(focusCalls,0,'Do not focus DOM before native IPC returns');
 assert.equal(nativeCalls,1);
 resolveNative({ok:true});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(focusCalls,1,'First click must restore input focus');
 assert.equal(context.document.activeElement,printElement);
 clickHandler({target:printElement,stopPropagation(){}});
 assert.equal(nativeCalls,1,'Click must not repeat native-focus IPC');
 pointerHandler({target:printElement,stopPropagation(){}});
 assert.equal(nativeCalls,2,'Next interaction should still focus normally');
 resolveNative({ok:true});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(focusCalls,2);
 console.log('FILTER INPUT FIRST CLICK/NATIVE FOCUS HANDSHAKE: PASS');
})().catch(err=>{console.error(err);process.exitCode=1;});
