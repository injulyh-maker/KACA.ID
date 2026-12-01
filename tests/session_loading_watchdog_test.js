'use strict';
const fs=require('fs');
const vm=require('vm');
const assert=require('assert');
const source=fs.readFileSync('src/app.js','utf8');
const css=fs.readFileSync('src/style.css','utf8');
const start=source.indexOf(' let flowStep=0,flowSlideLoadingTimer=null,flowLoadingEpoch=0;');
const end=source.indexOf('const setFlowStep=',start);
assert(start>=0&&end>start,'Session watchdog block missing');
assert(source.includes('showFlowLoadingFailure(\'Tidak berhasil memuat frame.'),'No explicit failed-preload recovery');
assert(source.includes("showFlowLoadingFailure('Gagal menyiapkan frame:"),'Frame exception not recovered');
assert(css.includes('#flowStabilityActions[hidden]'),'Hidden action overlay may intercept clicks');
const spinner={hidden:false},label={textContent:''},buttons={};
const actions={hidden:true,innerHTML:'',querySelector(selector){return buttons[selector]||null;}};
const loader={hidden:true,appendChild(){},querySelector(selector){return selector==='.flow-slide-loading-spinner'?spinner:null;}};
buttons['#flowStabilityRetry']={onclick:null};
buttons['#flowStabilityDashboard']={onclick:null};
let currentRoot={};let activeSession=null;let running=false;
const pending=[];
let navCount=0;
const context={
 sessionLifecycle:null,
 document:{createElement(){return actions;}},
 $:selector=>({'#flowSlideLoading':loader,'#flowSlideLoadingText':label})[selector],
 root:currentRoot,
 session:activeSession,
 frameLoadRunning:running,
 go:()=>{navCount++;return Promise.resolve();},
 showPreparedFrameStep:()=>{},
 console:{error(){},warn(){}},
 setTimeout(fn,ms){const x={fn,ms,cancelled:false};pending.push(x);return x;},
 clearTimeout(x){if(x)x.cancelled=true;}
};
context['$']=context.$;
context['$'].__content=currentRoot;
context['$']=selector=>selector==='#content'?currentRoot:({'#flowSlideLoading':loader,'#flowSlideLoadingText':label})[selector];
vm.runInNewContext(source.slice(start,end)+'\nthis.api={showFlowSlideLoading,hideFlowSlideLoading,showFlowLoadingFailure};',context);
const api=context.api;
api.showFlowSlideLoading(0);
assert.strictEqual(loader.hidden,false);
assert.strictEqual(pending.at(-1).ms,35000);
pending.at(-1).fn();
assert.strictEqual(actions.hidden,false,'Timeout must expose recovery');
assert.strictEqual(spinner.hidden,true,'Timeout must stop spinner');
assert(label.textContent.includes('35 detik'));
api.hideFlowSlideLoading();
assert.strictEqual(loader.hidden,true);
assert.strictEqual(actions.hidden,true);
api.showFlowSlideLoading(2);
const old=pending.at(-1);
api.showFlowSlideLoading(4);
old.fn();
assert.strictEqual(actions.hidden,true,'Old timeout must not alter newer slide');
assert.strictEqual(pending.at(-1).ms,15000);
api.showFlowLoadingFailure('Frame tidak ditemukan');
assert.strictEqual(actions.hidden,false);
assert.strictEqual(label.textContent,'Frame tidak ditemukan');
assert.strictEqual(loader.hidden,false);
context.session={id:'active'};
buttons['#flowStabilityDashboard'].onclick();
assert.strictEqual(navCount,0,'Active session must not be discarded');
context.session=null;
buttons['#flowStabilityDashboard'].onclick();
assert.strictEqual(navCount,1);
console.log('STABILITY LOADING WATCHDOG: PASS');
