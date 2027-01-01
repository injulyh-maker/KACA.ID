/* Android platform facade for the shared KACA renderer.
 * Only methods backed by real Android bridge operations are exposed here.
 * This file is groundwork; do not load src/app.js until the full contract is covered.
 */
(()=>{'use strict';
  const bridge=window.AndroidBooth;
  if(!bridge) throw new Error('AndroidBooth native bridge tidak tersedia');
  const listeners=new Set();
  let fullscreen=false;
  const parse=(raw,label)=>{
    let value;
    try{value=JSON.parse(raw||'{}');}catch{throw new Error(label+' dari Android tidak valid.');}
    return value;
  };
  const required=(name,...args)=>{
    const fn=bridge[name];
    if(typeof fn!=='function')throw new Error('Fitur Android belum tersedia: '+name);
    return fn.apply(bridge,args);
  };
  const api={
    platform:'android',
    capabilities:Object.freeze({
      settingsStorage:true,eventsStorage:true,fullscreen:true,externalNavigation:true,
      cameraCapture:true,videoCapture:true,usbPtp:true,androidPrintFramework:true,
      windowsDesktopCameraBackend:false,windowsPrinterDrivers:false,
      windowsLivePhotoPipeline:false,cloudGalleryUpload:false,cloudRemoteControl:false
    }),
    readSettings:async()=>parse(required('readSettings'),'Pengaturan'),
    writeSettings:async value=>{
      const raw=JSON.stringify(value??{});
      if(required('writeSettings',raw)!==true)throw new Error('Pengaturan gagal disimpan di perangkat.');
      return true;
    },
    readEvents:async()=>parse(required('readEvents'),'Data event'),
    writeEvents:async value=>{
      const raw=JSON.stringify(value??{activeEventId:null,events:[]});
      if(required('writeEvents',raw)!==true)throw new Error('Data event gagal disimpan di perangkat.');
      return true;
    },
    version:async()=>String(required('version')||'unknown'),
    isFullscreen:async()=>fullscreen,
    toggleFullscreen:async()=>{
      required('toggleFullscreen');
      fullscreen=!fullscreen;
      listeners.forEach(fn=>{try{fn(fullscreen);}catch(error){console.warn(error);}});
      return fullscreen;
    },
    onFullscreenChange:fn=>{
      if(typeof fn!=='function')return ()=>{};
      listeners.add(fn);
      return ()=>listeners.delete(fn);
    },
    openExternal:async url=>required('openUrl',String(url)),
    reportRendererError:async error=>{
      console.error('[KACA Android renderer]',error);
      return {reported:false,reason:'Android local logging adapter belum tersedia'};
    }
  };
  Object.defineProperty(window,'kaca',{configurable:false,enumerable:true,writable:false,value:Object.freeze(api)});
})();
