/* KACA.ID v0.9.95 — manual Cloud Frame library, offline-first.
 * Cloud is consulted only when the operator opens the library/imports.
 * No capture, video, payment, or automatic frame selection is changed.
 */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const https=require('https'),http=require('http');
const MAX=15*1024*1024, SIG=Buffer.from([137,80,78,71,13,10,26,10]);
const ID=/^[a-f0-9]{32}$/i;
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function requestBinary(origin,route,headers){
 return new Promise((resolve,reject)=>{
  const base=new URL(origin),url=new URL(route,base);
  const local=['localhost','127.0.0.1'].includes(base.hostname);
  if(base.origin!==url.origin || !(base.protocol==='https:'||(local&&base.protocol==='http:')))return reject(Error('Cloud URL tidak aman'));
  const req=(url.protocol==='https:'?https:http).get(url,{headers,timeout:20000},res=>{
   if(res.statusCode!==200){res.resume();return reject(Error('Unduh PNG gagal: HTTP '+res.statusCode));}
   const parts=[];let length=0;
   res.on('data',chunk=>{length+=chunk.length;if(length>MAX){req.destroy(Error('PNG melebihi 15 MB'));return;}parts.push(chunk);});
   res.on('end',()=>resolve(Buffer.concat(parts)));res.on('error',reject);
  });
  req.on('timeout',()=>req.destroy(Error('Unduh PNG timeout')));req.on('error',reject);
 });
}
function validateLayout(frame){
 if(!frame || !ID.test(String(frame.id||'')) || !/^[a-f0-9]{64}$/i.test(String(frame.sha256||'')))throw Error('Metadata frame Cloud tidak valid');
 if(!Number.isInteger(frame.size_bytes)||frame.size_bytes<8||frame.size_bytes>MAX)throw Error('Ukuran frame Cloud tidak valid');
 const l=frame.layout;
 if(!l || !['4R','2R Strip','Custom'].includes(l.paperSize) || !['portrait','landscape'].includes(l.orientation) ||
    !Array.isArray(l.layoutSlots)||l.layoutSlots.length<1||l.layoutSlots.length>8)throw Error('Layout frame Cloud tidak valid');
 for(const slot of l.layoutSlots){
  if(!slot||!['x','y','w','h'].every(k=>Number.isFinite(slot[k])))throw Error('Koordinat slot tidak valid');
  if(slot.x<0||slot.y<0||slot.w<=0||slot.h<=0||slot.x+slot.w>1.00001||slot.y+slot.h>1.00001)throw Error('Slot frame keluar batas');
 }
 return l;
}
function createManualFrameLibrary({userDir,configProvider,cloud,localJSON,log}){
 const dir=path.join(userDir,'cloud-frame-cache');
 const manifestFile=path.join(dir,'manual-library.json');
 let saved={};
 try{const data=JSON.parse(fs.readFileSync(manifestFile,'utf8'));if(data&&typeof data==='object'&&!Array.isArray(data))saved=data;}catch{}
 const save=()=>{
  fs.mkdirSync(dir,{recursive:true});
  const temp=manifestFile+'.tmp';
  fs.writeFileSync(temp,JSON.stringify(saved,null,2),{mode:0o600});fs.renameSync(temp,manifestFile);
 };
 function requireBooth(){
  const cfg=configProvider();
  if(!cfg?.boothId||!cfg?.boothKey||!cfg?.server)throw Error('Aktifkan Booth Cloud terlebih dahulu');
  return cfg;
 }
 async function list(){
  requireBooth();
  const data=await cloud('/agent/frame-studio/library',{timeout:20000});
  if(!Array.isArray(data.frames))throw Error('Daftar frame Cloud tidak valid');
  return data.frames.slice(0,500).map(f=>({
   id:f.id,name:String(f.name||'Frame Cloud').slice(0,160),
   width:Number(f.width)||0,height:Number(f.height)||0,
   version:Number(f.version)||1,size_bytes:f.size_bytes,sha256:f.sha256,layout:f.layout
  }));
 }
 async function importFrames(input){
  const ids=input?.ids,eventId=input?.eventId||null;
  if(!Array.isArray(ids)||!ids.length||ids.length>50||ids.some(id=>!ID.test(String(id))))throw Error('Pilih 1–50 frame Cloud');
  if(eventId!==null&&!/^[a-f0-9]{16}$/.test(eventId))throw Error('ID event tidak valid');
  const cfg=requireBooth();
  // Never import during an active session, and fail closed if the camera backend is unavailable.
  const state=await localJSON('/api/cloud/booth-state');
  if(state.session_active)throw Error('Selesaikan sesi foto/video sebelum mengimpor frame');
  const frames=await list(),results=[];
  for(const id of [...new Set(ids)]){
   const meta=frames.find(f=>f.id===id);
   if(!meta)throw Error('Frame tidak ada pada akun Cloud ini');
   const layout=validateLayout(meta);
   const file=path.join(dir,id+'.png');
   let png;
   try{const cached=fs.readFileSync(file);if(cached.length===meta.size_bytes&&sha(cached)===meta.sha256&&cached.subarray(0,8).equals(SIG))png=cached;}catch{}
   if(!png){
    png=await requestBinary(cfg.server,'/api/agent/frame-studio/library/'+id+'/png',
     {'X-Booth-Id':cfg.boothId,'X-Booth-Key':cfg.boothKey});
    if(png.length!==meta.size_bytes||sha(png)!==meta.sha256||!png.subarray(0,8).equals(SIG))throw Error('Checksum PNG tidak cocok: '+meta.name);
    fs.mkdirSync(dir,{recursive:true});
    const temp=file+'.tmp';fs.writeFileSync(temp,png,{mode:0o600});fs.renameSync(temp,file);
   }
   const key=(eventId||'default')+':'+id;
   let localId=(saved[key]?.sha256===meta.sha256?saved[key].localId:null);
   if(localId){
    const local=await localJSON('/api/frames');
    if(!(local.frames||[]).some(f=>f.id===localId&&String(f.event_id||'')===String(eventId||'')))localId=null;
   }
   if(!localId){
    // Imported into KACA.ID local frame library so existing capture pipeline works offline.
    const response=await localJSON('/api/frames/import',{method:'POST',json:{
     name:meta.name,data_url:'data:image/png;base64,'+png.toString('base64'),
     media_mode:'photo',event_id:eventId
    }});
    localId=response?.frame?.id;
    if(!/^[a-f0-9]{12,32}$/i.test(String(localId||'')))throw Error('Impor frame lokal gagal');
   }
   saved[key]={id,localId,sha256:meta.sha256,version:meta.version,storedAt:Date.now()};
   save();
   results.push({id,local_id:localId,name:meta.name,layout});
   log('info','Cloud frame imported into local library: '+id);
  }
  return {ok:true,imported:results};
 }
 return {list,importFrames};
}
module.exports={createManualFrameLibrary,validateLayout};
