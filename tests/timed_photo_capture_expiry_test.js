'use strict';
const fs=require('fs');
const vm=require('vm');
const assert=require('node:assert/strict');
const app=fs.readFileSync('src/app.js','utf8');
const css=fs.readFileSync('src/style.css','utf8');
const backend=fs.readFileSync('backend/camera_server.py','utf8');
assert(backend.includes("if path == '/api/session/abandon-empty':"),'Missing safe empty session cleanup endpoint');
assert(backend.includes("active_session.get('session_mode') != 'timed' or active_session.get('photos')"),'Must not delete photo sessions');

const first=app.indexOf(' const enterSelection=async(reason)=>');
const last=app.indexOf(' start.onclick=async()=>',first);
assert(first>0&&last>first,'Timed completion controller was not found');
const block=app.slice(first,last);
const elements={
 '#shotProgress':{style:{}},
 '#previewTimer':{hidden:true,textContent:''},
 '#timedEmptyRecovery':{hidden:true,textContent:'',children:[],append(...items){this.children.push(...items);}},
};
const take={disabled:false},endCapture={disabled:false};
const status={textContent:''},liveStatus={textContent:''},overlay={hidden:true,classList:{remove(){}}};
const gallery={innerHTML:'',children:[],appendChild(el){this.children.push(el)},querySelectorAll(){return []}};
let stopCount=0,transitionCount=0,backendCalls=0,drawCount=0;
const context={
 mode:'timed',session:{id:'S1'},photos:[{number:1}],busy:false,
 endingCapture:false,selectionMode:false,timedExpired:false,
 timedExpiryPending:false,timedExpiryRunning:false,deadline:Date.now()-10,
 durationMinutes:1,take,endCapture,status,liveStatus,overlay,selectionControls:{hidden:true},
 finish:{textContent:'xx'},selectedNumbers:[],activeSlotIndex:-1,progress:{style:{}},
 timerEl:{hidden:true,textContent:''},target:()=>2,
 $cap:id=>elements[id],stopTimer(){stopCount++},draw(){drawCount++},update(){},
 api(){backendCalls++;return new Promise(()=>{});},setFlowStep(n){if(n===4)transitionCount++;},
 document:{createElement(tag){return {tagName:tag,style:{},textContent:'',className:'',onclick:null,append(){}};}},
 go:()=>Promise.resolve(true),console:{warn(){},error(){}},Date,Promise
};
vm.runInNewContext(block+';this.timedAPI={enterSelection,completeTimedExpiry,tick,showTimedEmptyRecovery};',context);
async function flush(){await new Promise(resolve=>setImmediate(resolve));}
(async()=>{
 context.timedAPI.tick();await flush();
 assert.equal(transitionCount,1,'Timed session with photos must reach filter without waiting for backend stop. Status: '+status.textContent);
 assert.equal(context.selectionMode,true);
 assert.equal(backendCalls,1);
 assert.equal(take.disabled,true);
 assert(stopCount>=1);
 context.timedAPI.tick();await flush();
 assert.equal(transitionCount,1,'Expiry must transition only once');
 // In-flight capture at timeout: allow capture to complete, then leave camera.
 context.session={id:'S2'};context.photos=[{number:2}];context.selectionMode=false;
 context.timedExpired=false;context.timedExpiryRunning=false;context.busy=true;
 context.deadline=Date.now()-10;
 context.timedAPI.tick();await flush();
 assert.equal(transitionCount,1,'Must not leave camera while shutter request in flight');
 assert.equal(context.timedExpiryPending,true);
 context.busy=false;await context.timedAPI.completeTimedExpiry();
 assert.equal(transitionCount,2,'Pending expiry must transition after capture finishes');
 // Empty sessions should offer an actionable dashboard path instead of dead filter.
 context.session={id:'S3'};context.photos=[];context.selectionMode=false;
 context.timedExpired=false;context.timedExpiryRunning=false;context.busy=false;
 context.deadline=Date.now()-10;
 context.timedAPI.tick();await flush();
 assert.equal(transitionCount,2,'Do not open a filter with zero photos');
 assert.equal(elements['#timedEmptyRecovery'].hidden,false);
 assert(elements['#timedEmptyRecovery'].children.some(e=>e.tagName==='button'),'Recovery needs a dashboard button');
 assert(status.textContent.includes('tanpa foto'));
 const dashboardButton=elements['#timedEmptyRecovery'].children.find(e=>e.tagName==='button');
 let abandonedId='',dashboardVisits=0;
 context.api=async (route,opts)=>{if(route==='/api/session/abandon-empty')abandonedId=JSON.parse(opts.body).session_id;return {ok:true};};
 context.go=async page=>{if(page==='dashboard')dashboardVisits++;};
 await dashboardButton.onclick();
 assert.equal(abandonedId,'S3','Empty-session recovery must close only the matching session ID');
 assert.equal(context.session,null,'Abandoned timed session must be removed before navigation');
 assert.equal(dashboardVisits,1);

 assert(css.includes('KACA_TIMED_CAPTURE_RECOVERY_V1'),'Recovery CSS missing');
 assert(css.includes('content:none!important;display:none!important'),'Decorative plus must be removed');
 const ds=app.indexOf(' const draw=()=>{gallery.innerHTML=',first-9000);
 const de=app.indexOf(' const stopTimer=()=>',ds);
 assert(ds>0&&de>ds,'Gallery drawer missing');
 let shutterClicks=0;
 const buttons=[];
 const g={innerHTML:'',appendChild(button){buttons.push(button);},querySelectorAll(){return []}};
 const vars={
 mode:'timed',selectionMode:false,session:{id:'S4'},photos:[],busy:false,
 endingCapture:false,timedExpired:false,gallery:g,take:{disabled:false,click(){shutterClicks++;}},
 target:()=>2,selectedNumbers:[],activeSlotIndex:0,update(){},
 document:{createElement(){return {setAttribute(){},disabled:false,id:'',onclick:null};}}
 };
 vm.runInNewContext(app.slice(ds,de)+';this.drawNow=draw;',vars);
 vars.drawNow();
 assert.equal(buttons.length,1,'Gallery needs a real interactive + button');
 assert.equal(buttons[0].id,'timedGalleryAddPhoto');
 buttons[0].onclick();
 assert.equal(shutterClicks,1,'Plus button must trigger shutter');
 vars.busy=true;vars.drawNow();assert(buttons.at(-1).disabled,'Busy shutter must disable plus button');
 assert(app.includes("if(mode==='timed'&&(timedExpired||Date.now()>=deadline))"),'Guard against post-expiry photo');
 assert(app.includes("if(mode==='timed'&&session&&!selectionMode&&(timedExpiryPending||timedExpired||Date.now()>=deadline))"),'Finish in-flight capture after timer');
 console.log('TIMED PHOTO CAPTURE + EXPIRY RECOVERY: PASS');
})().catch(err=>{console.error(err);process.exitCode=1});
