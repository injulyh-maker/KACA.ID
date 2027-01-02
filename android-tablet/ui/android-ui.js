/* KACA.ID Android bridge: Windows HTML/CSS shell + Android-supported actions.
   No fake printer/DSLR/Live Photo support; unsupported controls state that clearly. */
(()=>{'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const native=window.AndroidBooth;
const settingsKey='kaca_android_ui_settings_v1';
const defaultSettings={dashboardTitle:'KACA Studio',dashboardAccent:'#d23a2b',dashboardSurface:'#ffffff',dashboardInk:'#171717',enablePhotoMode:true,enableVideoMode:true,countdown:3,photoCount:3,jpegQuality:95,videoDuration:30,cameraFacing:'user',mirrorPreview:false,showGallery:true,retakeEnabled:true};
let storedSettings={};
try{
 const raw=typeof native?.readUiSettings==='function'?native.readUiSettings():'{}';
 const parsed=JSON.parse(raw||'{}');
 if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))storedSettings=parsed;
}catch{}
if(!Object.keys(storedSettings).length){
 try{const legacy=JSON.parse(localStorage.getItem(settingsKey)||'{}');if(legacy&&typeof legacy==='object'&&!Array.isArray(legacy))storedSettings=legacy;}catch{}
}
let settings={...defaultSettings,...storedSettings};
let page='dashboard',stream=null,lastPhoto='',framePreview='',drawer=false,galleryTimer=null,previewId='',previewPlaceholder='',previewRequest=0,photoSession=null,capturePending=false,capturePendingTimer=null;
settings.jpegQuality=Math.min(100,Math.max(65,Number(settings.jpegQuality)||95));
settings.videoDuration=Math.min(180,Math.max(5,Number(settings.videoDuration)||30));
settings.cameraFacing=['user','environment'].includes(settings.cameraFacing)?settings.cameraFacing:'user';
settings.printPaper=['4R','2R','2R_STRIP'].includes(settings.printPaper)?settings.printPaper:'4R';settings.printFit=settings.printFit==='fill'?'fill':'fit';
const save=()=>{
 const raw=JSON.stringify(settings);
 if(typeof native?.saveUiSettings==='function'&&native.saveUiSettings(raw)===false)throw new Error('Pengaturan Android gagal disimpan.');
 try{localStorage.setItem(settingsKey,raw);}catch(e){console.warn('Cache WebView tidak tersedia; pengaturan tersimpan di Android.',e);}
};
const titles={dashboard:'Dashboard',setup:'Setup Wizard',capture:'Capture Studio',videoCapture:'Video Studio',events:'Manajemen Event',sessionSettings:'Pengaturan Sesi',generalSettings:'Pengaturan Umum',frames:'Frame & Layout',filters:'Filter Foto',output:'Output & Cetak',archive:'Arsip Sesi',voucher:'Voucher',payment:'Pembayaran',devices:'Pengaturan Perangkat',printers:'Printer & Kertas',appearance:'Tampilan & Tema',license:'Lisensi KACA.ID',cloudControl:'Cloud Control'};
function status(){try{return JSON.parse(native.status());}catch(e){return {active:false,message:'Android Bridge belum siap'}}}
function badge(){const b=$('.sidebar-bottom');if(!b)return;let s=status();b.innerHTML=`<span class="status-dot"></span> ${s.active?'Lisensi lokal aktif':'Lisensi belum aktif'}<small>${esc(s.boothName||'KACA.ID Android')}</small>`;}
function display(name,html,photoFlow=false,flowStep=0){if(galleryTimer){clearInterval(galleryTimer);galleryTimer=null;}stopPreview();page=name;window.kacaCurrentMenu=name;document.body.classList.toggle('dashboard-mode',name==='dashboard');document.body.classList.toggle('photo-session-mode',Boolean(photoFlow));document.body.classList.toggle('android-capture-mode',!photoFlow&&(name==='capture'||name==='videoCapture'));$('#pageTitle').textContent=titles[name]||'KACA.ID';document.querySelectorAll('.nav-item').forEach(e=>e.classList.toggle('active',e.dataset.page===name));$('#content').classList.toggle('photo-session-content',Boolean(photoFlow));if(photoFlow){$('#content').dataset.flowStep=String(flowStep||(name==='customerFrame'?2:name==='capture'?3:0));}$('#content').innerHTML=html;document.body.classList.remove('android-drawer-open');const scroll=document.querySelector('.main');if(scroll)scroll.scrollTop=0;window.scrollTo(0,0);badge();}
function panel(title,body){return `<div class="panel"><div class="eyebrow2">KACA.ID / ANDROID TABLET</div><h3>${title}</h3>${body}</div>`;}
function androidPhotoFlowSteps(active){
 const stages=[['Transaksi',1],['Pilih Frame',2],['Foto',3],['Filter',4],['Hasil',5]];
 return '<nav class="photo-flow-steps" aria-label="Tahapan sesi foto">'+stages.map(([label,step])=>'<div class="flow-step '+(step<active?'done':step===active?'active':'')+'" '+(step===active?'aria-current="step"':'')+'><b>0'+step+'</b><span>'+label+'</span></div>').join('')+'</nav>';
}
function toast(msg){let el=$('#androidMessage');if(!el){el=document.createElement('div');el.id='androidMessage';el.className='notice';el.style.marginTop='10px';$('#content').prepend(el);}el.textContent=msg;}
function gate(){const s=status();if(s.active)return true;license();toast('Sesi terkunci: lisensi aktif diperlukan untuk sesi foto/video. '+(s.message||''));return false;}
function stopPreview(){previewRequest++;previewId='';previewPlaceholder='';if(stream){stream.getTracks().forEach(t=>{try{t.stop();}catch{}});stream=null;}}
async function livePreview(id,placeholder){
 previewId=id;previewPlaceholder=placeholder||'';const request=++previewRequest;
 if(stream){stream.getTracks().forEach(t=>{try{t.stop();}catch{}});stream=null;}
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('WebView camera API unavailable');
  const next=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:settings.cameraFacing}}});
  if(request!==previewRequest){next.getTracks().forEach(t=>t.stop());return;}
  const v=document.getElementById(id);if(!v){next.getTracks().forEach(t=>t.stop());return;}
  stream=next;v.srcObject=next;v.style.transform=settings.mirrorPreview?'scaleX(-1)':'none';
  await v.play();
  if(request!==previewRequest){next.getTracks().forEach(t=>t.stop());return;}
  if(placeholder){const p=document.getElementById(placeholder);if(p)p.style.display='none';}
  next.getVideoTracks().forEach(track=>{track.onended=()=>{if(request===previewRequest&&document.visibilityState==='visible')setTimeout(resumeAndroidPreview,250);};});
 }catch(e){
  if(request===previewRequest&&placeholder){const p=document.getElementById(placeholder);if(p)p.textContent='Preview kamera terputus atau belum tersedia. Aktifkan ulang kamera atau gunakan tombol ambil foto.';}
 }
}
function resumeAndroidPreview(){
 if(document.visibilityState==='hidden')return;
 if(page==='dashboard'){const v=document.getElementById('androidDashVideo');if(v&&(!stream||stream.getVideoTracks().some(t=>t.readyState!=='live')||v.srcObject!==stream))void livePreview('androidDashVideo','dashCameraPlaceholder');return;}
 if(page==='capture'||page==='videoCapture'){
  const source=document.getElementById('ptpCameraSelect');
  if(source?.value?.startsWith('usb:'))return;
  const v=document.getElementById('androidCaptureVideo');
  if(v&&(!stream||stream.getVideoTracks().some(t=>t.readyState!=='live')||v.srcObject!==stream))void livePreview('androidCaptureVideo');
 }
}
function dashboard(){const title=esc(settings.dashboardTitle||'KACA Studio');const galleryImages=Array.isArray(settings.galleryImages)?settings.galleryImages.filter(x=>typeof x==='string'&&x.startsWith('data:image/jpeg;base64,')).slice(0,4):[];display('dashboard',`<div class="studio-dashboard" style="--dash-accent:${esc(settings.dashboardAccent)};--dash-surface:${esc(settings.dashboardSurface)};--dash-ink:${esc(settings.dashboardInk)}"><div class="dash-shade"></div><button class="dash-home" id="adminHome" title="Pengaturan Admin">⌂</button><div class="dash-content"><div class="dash-brand" data-ui-part="brand"><h1>${title}</h1></div><section class="dash-camera-card" data-ui-part="preview"><div class="dash-camera-window"><video id="androidDashVideo" autoplay muted playsinline></video><div class="dash-camera-placeholder" id="dashCameraPlaceholder"><span>◉</span><b>Menunggu kamera</b><small>Memeriksa kamera tablet…</small></div><span class="dash-camera-state">KAMERA ANDROID</span></div><div class="dash-mode-actions" data-ui-part="actions">${settings.enablePhotoMode?'<button class="dash-start" id="startPhotoSession"><span class="dash-mode-icon">📷</span><span>PHOTO</span></button>':''}${settings.enableVideoMode?'<button class="dash-start dash-video-start" id="startVideoSession"><span class="dash-mode-icon">🎥</span><span>VIDEO</span></button>':''}</div></section></div><section class="dash-gallery-section" data-ui-part="gallery" ${settings.showGallery?'':'hidden'}><div class="dash-gallery-track">${galleryImages.length?galleryImages.map((src,i)=>`<img class="android-gallery-card" src="${src}" alt="Foto galeri ${i+1}">`).join(''):'<div class="dash-gallery-empty">Upload foto contoh Anda melalui menu Tampilan & Tema</div>'}</div></section></div>`);$('#adminHome').onclick=()=>go('generalSettings');$('#startPhotoSession')?.addEventListener('click',startCustomerPhotoFlow);$('#startVideoSession')?.addEventListener('click',()=>go('videoCapture'));void livePreview('androidDashVideo','dashCameraPlaceholder');if(galleryImages.length>1){galleryTimer=setInterval(()=>{const area=$('.dash-gallery-section');if(!area)return;const width=area.clientWidth||250;const next=area.scrollLeft+Math.round(width*.75);area.scrollTo({left:next>=area.scrollWidth-area.clientWidth-5?0:next,behavior:'smooth'});},4300);}}
function startCustomerPhotoFlow(){
 if(!gate())return;
 if(settings.enableVoucherPayment===true||settings.enableQrisPayment===true){toast('Sesi belum dapat dimulai: checkout Voucher/QRIS Android belum tersedia. Nonaktifkan kedua metode pembayaran untuk sesi gratis.');return;}
 let catalog=[];try{catalog=JSON.parse(native.listCustomerFrames?.()||'[]');}catch(e){console.warn('Frame catalog',e);}
 let chosen=String(native.getActiveCustomerFrame?.()||'');
 const render=()=>{
  display('customerFrame',`<div class="android-customer-frame-flow">${androidPhotoFlowSteps(2)}<div class="eyebrow2">KACA.ID / CUSTOMER PHOTO SESSION</div><h2>Pilih Frame Foto</h2><p class="muted">Pilih frame yang disiapkan operator atau gunakan tanpa frame.</p><div class="android-catalog-customer-grid"><button type="button" class="android-catalog-choice ${!chosen?'is-selected':''}" data-frame-choice=""><div class="android-catalog-empty">Tanpa Frame</div><b>Tanpa Frame</b></button>${catalog.map(f=>`<button type="button" class="android-catalog-choice ${chosen===f.name?'is-selected':''}" data-frame-choice="${esc(f.name)}"><img alt="" data-frame-preview="${esc(f.name)}"><b>${esc(f.name)}</b></button>`).join('')}</div><div class="android-customer-frame-actions"><button type="button" class="btn secondary" id="customerFrameBack">KEMBALI</button><button type="button" class="btn" id="customerFrameContinue">LANJUT KE FOTO</button></div><p class="android-customer-frame-note">Katalog disimpan secara lokal pada tablet.</p></div>`,true);
  catalog.forEach(f=>{const img=document.querySelector('[data-frame-preview="'+CSS.escape(f.name)+'"]');if(img)img.src=native.getCustomerFramePreview?.(f.name)||'';});const frameRoot=$('#content .android-customer-frame-flow'),frameGrid=frameRoot?.querySelector('.android-catalog-customer-grid');frameRoot?.classList.add('flow-frame-panel');frameGrid?.classList.add('flow-frame-grid');frameGrid?.querySelectorAll('.android-catalog-choice').forEach(card=>{card.classList.add('flow-frame-choice');card.classList.toggle('chosen',card.classList.contains('is-selected'));});const frameActions=frameRoot?.querySelector('.android-customer-frame-actions');if(frameRoot&&frameGrid&&!frameRoot.querySelector('.flow-frame-layout')){const layout=document.createElement('div');layout.className='flow-frame-layout';const list=document.createElement('div');list.className='flow-frame-list-wrap';const listLabel=document.createElement('div');listLabel.className='flow-frame-list-label';listLabel.textContent='DAFTAR FRAME';const preview=document.createElement('div');preview.className='flow-frame-preview-wrap';const previewLabel=document.createElement('div');previewLabel.className='flow-frame-preview-label';previewLabel.textContent='PREVIEW FRAME TERPILIH';const previewStage=document.createElement('div');previewStage.className='flow-frame-preview-stage';const previewImage=document.createElement('img');previewImage.id='flowFramePreviewImage';previewImage.alt='Preview frame terpilih';previewImage.hidden=!chosen;const empty=document.createElement('span');empty.className='empty';empty.id='androidFrameNoPreview';empty.textContent='Tanpa Frame';empty.hidden=Boolean(chosen);if(chosen)previewImage.src=native.getCustomerFramePreview?.(chosen)||'';previewStage.append(previewImage,empty);list.append(listLabel,frameGrid);preview.append(previewLabel,previewStage);if(frameActions){frameActions.id='flowFrameNextMount';preview.append(frameActions);}layout.append(list,preview);frameGrid.replaceWith(layout);}
  document.querySelectorAll('[data-frame-choice]').forEach(btn=>btn.onclick=()=>{chosen=btn.dataset.frameChoice||'';const ok=chosen?native.selectCustomerFrame?.(chosen):native.clearCustomerFrame?.();if(ok!==true){toast('Frame gagal diaktifkan.');return;}render();});
  $('#customerFrameBack').onclick=dashboard;
  $('#customerFrameContinue').onclick=()=>{const voucherEnabled=settings.enableVoucherPayment===true,qrisEnabled=settings.enableQrisPayment===true;if(voucherEnabled||qrisEnabled){toast('Sesi belum dapat dimulai: checkout Voucher/QRIS Android belum tersedia.');return;}capture(false,false);};
 };render();
}
function license(){const s=status();display('license',panel('Aktivasi Akun & Lisensi',`<p class="muted">Gunakan akun Cloud dan satu lisensi untuk satu tablet. Setelah aktif, sesi foto dapat berjalan offline sampai tanggal lisensi berakhir.</p><div class="android-status" id="licenseState">${esc(s.message)}</div><div class="form-grid"><div class="field"><label>Alamat server Cloud (HTTPS)</label><input value="https://kacastudio.id" readonly></div><div class="field"><label>Nama booth</label><input id="licenseBooth" value="${esc(s.boothName||'KACA-TABLET')}"></div><div class="field"><label>Email akun</label><input id="licenseEmail" type="email" autocomplete="email"></div><div class="field"><label>Password akun</label><input id="licensePassword" type="password" autocomplete="current-password"></div><div class="field"><label>Kode lisensi</label><input id="licenseCode" autocomplete="off" placeholder="KACA-XXXXXXXX-XXXXXXXXXX"></div></div><div class="actions wrap"><button class="btn" id="licenseActivate">Aktifkan Lisensi</button><button class="btn secondary" id="licenseVerify">Periksa Lisensi Offline</button><button class="btn secondary" id="licensePackages">Lihat Paket & Harga</button></div>`));$('#licenseActivate').onclick=()=>{const bo=$('#licenseBooth').value.trim(),em=$('#licenseEmail').value.trim(),pw=$('#licensePassword').value,co=$('#licenseCode').value.trim();if(!bo||!em||!pw||!co){toast('Lengkapi semua kolom.');return;}$('#licenseActivate').disabled=true;native.activate(em,pw,co,bo);$('#licensePassword').value='';toast('Memeriksa akun dan lisensi melalui Cloud…');};$('#licenseVerify').onclick=()=>license();$('#licensePackages').onclick=()=>native.openUrl('https://kacastudio.id/paket');}
function cloudControl(){const s=status();display('cloudControl',panel('Cloud Account & Lisensi Multi Booth',`<p class="muted">Sesi Android disinkronkan ke Cloud yang sama dengan Windows. Foto asli tetap tersimpan di tablet; sinkronisasi beta mengirim metadata sesi.</p><div class="notice" id="cloudInfo">${esc(s.message)}</div><div class="form-grid"><div class="field"><label>Nama Booth</label><input readonly value="${esc(s.boothName||'—')}"></div><div class="field"><label>Server Cloud</label><input readonly value="https://kacastudio.id"></div></div><div class="actions wrap"><button class="btn" id="cloudActivate">Aktivasi Akun / Lisensi</button><button class="btn secondary" id="cloudSync">Sinkronkan Sekarang</button></div>`));$('#cloudActivate').onclick=license;$('#cloudSync').onclick=()=>{if(!gate())return;toast('Mengirim sesi ke Cloud…');native.sync();};}
function capture(video=false,preserveSession=false){if(video&&!settings.enableVideoMode){toast('Mode VIDEO dinonaktifkan pada Pengaturan Sesi.');return;}if(!video&&!settings.enablePhotoMode){toast('Mode PHOTO dinonaktifkan pada Pengaturan Sesi.');return;}if(!gate())return;if(!video&&!preserveSession){const sourceIndexes=androidSessionPhotoSources();photoSession={target:sourceIndexes.length,photos:[],index:0,composing:false,composed:false,filter:'original',filterConfirmed:false};native.beginPhotoSession?.();}const shotNumber=photoSession?.photos?.length?Math.min(photoSession.photos.length+1,photoSession.target):1;
display(video?'videoCapture':'capture',`${video?'':androidPhotoFlowSteps(3)}<div class="capture-grid"><div class="panel"><div class="eyebrow2">KACA.ID / ${video?'VIDEO':'CAPTURE'} STUDIO</div><h3>${video?'Sesi Video':'Sesi Pemotretan'}</h3>${video?'':`<div class="android-session-progress" aria-label="Progres foto sesi"><div class="android-session-progress-label"><b>Foto ${shotNumber} dari ${photoSession?.target||settings.photoCount||3}</b><span>${Math.round(((photoSession?.photos?.length||0)/(photoSession?.target||settings.photoCount||3))*100)}% selesai</span></div><div class="android-session-progress-track"><span style="width:${Math.round(((photoSession?.photos?.length||0)/(photoSession?.target||settings.photoCount||3))*100)}%"></span></div><div class="android-session-progress-dots">${Array.from({length:photoSession?.target||settings.photoCount||3},(_,i)=>`<span class="${i<(photoSession?.photos?.length||0)?'is-done':i===shotNumber-1?'is-current':''}">${i+1}</span>`).join('')}</div></div>`}
<div class="capture-preview" id="capturePreview"><video id="androidCaptureVideo" autoplay muted playsinline></video><div class="preview-tools"><button type="button" class="preview-icon-button preview-mirror-button" id="mirrorButton" title="Mirror kamera" aria-label="Mirror kamera"><img class="preview-icon-asset" src="assets/mirror-camera.svg" alt=""></button></div><div class="count-overlay" id="countOverlay" hidden></div><button class="preview-start-button" id="flowStart">${video?'MULAI VIDEO':'MULAI SESI'}</button><div class="preview-bottom-controls"><button type="button" class="preview-tool-button" id="takePhoto">${video?'REKAM VIDEO':'AMBIL FOTO'}</button></div></div><div class="capture-settings"><div class="field"><label>Jumlah Foto Sesi</label><div class="android-readonly">${video?'1 video':(photoSession?.target||settings.photoCount||3)+' foto dalam sesi'}</div></div><div class="field"><label>Countdown Capture</label><select id="shotCountdown">${[0,3,5,10].map(n=>`<option value="${n}" ${Number(settings.countdown)===n?'selected':''}>${n===0?'Tanpa countdown':n+' detik'}</option>`).join('')}</select></div></div><div class="android-note">${video?'Android merekam video menggunakan kamera perangkat. Live Photo WEBM, driver DSLR Canon khusus masih memerlukan adaptasi vendor.':'Hasil kamera Android disimpan ke galeri dengan frame PNG yang Anda unggah. Pengaturan desktop tertentu masih dalam tahap porting.'}</div><div id="captureStatus" class="notice">Siap mengambil foto dari kamera Android.</div></div><div class="panel"><div class="session-photos-heading"><div><div class="eyebrow2">SESSION PHOTOS</div><h3>Foto dalam Sesi</h3></div><button type="button" class="btn secondary session-retake-button" id="retakePhoto">↶ RETAKE</button><button type="button" id="retakeCurrentPhoto" hidden>Retake foto saat ini</button></div><div class="progress-track"><div id="androidShotProgress"></div></div><div class="shot-counter" id="androidShotCounter">0 foto</div><div class="shot-gallery" id="shotGallery"></div></div></div>`,!video);if(!video){const tray=$('#shotGallery');if(tray){const shots=photoSession?.photos||[];tray.innerHTML=shots.map((src,i)=>'<div class="shot-thumb"><img src="'+src+'" alt="Foto '+(i+1)+'"><span>Foto '+(i+1)+'</span></div>').join('')||'<div class="empty">Belum ada foto. Mulai sesi untuk mengambil gambar.</div>';const counter=$('#androidShotCounter');if(counter)counter.textContent=shots.length+' foto';const progress=$('#androidShotProgress');if(progress)progress.style.width=Math.round((shots.length/(photoSession?.target||1))*100)+'%';}$('#retakePhoto')?.addEventListener('click',()=>{if(settings.retakeEnabled!==false)retakeSessionPhoto();});$('#retakeCurrentPhoto')?.addEventListener('click',()=>{if(settings.retakeEnabled!==false)retakeSessionPhoto();});$('#mirrorButton')?.addEventListener('click',()=>{settings.mirrorPreview=!settings.mirrorPreview;save();const camera=$('#androidCaptureVideo');if(camera)camera.style.transform=settings.mirrorPreview?'scaleX(-1)':'none';$('#mirrorButton')?.classList.toggle('active',settings.mirrorPreview);});$('#mirrorButton')?.classList.toggle('active',!!settings.mirrorPreview);}
if(!video){
 const settingsArea=document.querySelector('.capture-settings');
 const ptp=document.createElement('div');ptp.className='field';
 const select=document.createElement('select');select.id='ptpCameraSelect';
 const label=document.createElement('label');label.textContent='Sumber Kamera Foto';label.htmlFor=select.id;
 select.innerHTML='<option value="tablet">Kamera Android</option>';
 try{
  const devices=JSON.parse(native.scanDevices()).usb||[];
  for(const device of devices){
   if(!device.ptpCompatible)continue;
   const option=document.createElement('option');
   option.value='usb:'+Number(device.deviceId);
   option.textContent='DSLR USB/PTP — '+(device.name||'Kamera')+' ('+(device.vendorId||'')+':'+(device.productId||'')+')';
   select.appendChild(option);
  }
 }catch(e){console.warn('PTP scan',e);}
 const tip=document.createElement('small');
 tip.textContent='DSLR memakai perintah shutter PTP standar. Live View memerlukan protokol vendor.';
 const hint=document.createElement('div');hint.id='ptpLiveHint';hint.className='android-ptp-hint';
 hint.textContent='Kamera DSLR/PTP dipilih — komposisi melalui layar kamera DSLR. Live preview belum tersedia.';
 hint.hidden=true;
 document.getElementById('capturePreview')?.appendChild(hint);
 ptp.append(label,select,tip);settingsArea?.appendChild(ptp);
 const selected='usb:'+String(settings.usbPtpId??'');
 if(settings.photoSource==='ptp'&&Array.from(select.options).some(o=>o.value===selected))select.value=selected;
 const update=()=>{
  const ptpSelected=select.value.startsWith('usb:');
  settings.photoSource=ptpSelected?'ptp':'tablet';
  if(ptpSelected)settings.usbPtpId=Number(select.value.slice(4));
  save();
  const videoElement=document.getElementById('androidCaptureVideo');
  const liveHint=document.getElementById('ptpLiveHint');
  if(liveHint)liveHint.hidden=!ptpSelected;
  if(videoElement)videoElement.hidden=ptpSelected;
  if(ptpSelected){stopPreview();const el=document.getElementById('captureStatus');if(el)el.textContent='PTP USB dipilih, Live View belum tersedia.';}
  else void livePreview('androidCaptureVideo');
 };
 select.addEventListener('change',update);
 update();
}else void livePreview('androidCaptureVideo');
let busy=false;const start=async()=>{if(busy||capturePending)return;busy=true;const n=Number($('#shotCountdown').value)||0;settings.countdown=n;save();const action=()=>{if(video)native.recordVideo();else{const src=document.getElementById('ptpCameraSelect')?.value||'tablet';if(src.startsWith('usb:')){const status=document.getElementById('captureStatus');if(status)status.textContent='Memotret DSLR USB/PTP dan mengunduh JPEG...';native.captureUsbPtp(Number(src.slice(4)));}else native.capture();}};for(let i=n;i>0;i--){if(page!==(video?'videoCapture':'capture')){busy=false;return;}const overlay=$('#countOverlay');if(!overlay)break;overlay.hidden=false;overlay.textContent=i;androidPlayAudio('countdown',i);await new Promise(res=>setTimeout(res,1000));}if(page!==(video?'videoCapture':'capture')){busy=false;return;}if($('#countOverlay'))$('#countOverlay').hidden=true;if(!video)androidPlayAudio('shutter',0);capturePending=true;clearTimeout(capturePendingTimer);capturePendingTimer=setTimeout(()=>{capturePending=false;capturePendingTimer=null;const button=$('#takePhoto');if(button)button.disabled=false;toast('Waktu tunggu kamera habis. Periksa kamera lalu coba lagi.');},45000);const button=$('#takePhoto');if(button)button.disabled=true;try{action();}catch(error){capturePending=false;clearTimeout(capturePendingTimer);capturePendingTimer=null;if(button)button.disabled=false;toast('Kamera gagal dimulai: '+error.message);}busy=false;};$('#flowStart').onclick=start;$('#takePhoto').onclick=start;}
function frames(){
 try{
  if(typeof native?.getFramePreview==='function'){
   const saved=String(native.getFramePreview()||'');
   if(saved.startsWith('data:image/png;base64,'))framePreview=saved;
  }
 }catch(e){console.warn('Tidak dapat memuat preview frame tersimpan',e);}
 let slots=Array.isArray(settings.layoutSlots)&&settings.layoutSlots.length
  ?settings.layoutSlots.map((s,i)=>({x:Number(s.x)||0,y:Number(s.y)||0,w:Number(s.w)||.45,h:Number(s.h)||.42,photo_index:Number.isInteger(Number(s.photo_index))?Number(s.photo_index):i}))
  :Array.from({length:Math.min(8,Math.max(1,Number(settings.photoCount)||3))},(_,i)=>{const n=Math.min(8,Math.max(1,Number(settings.photoCount)||3)),cols=n===1?1:2,rows=Math.ceil(n/cols),gap=.025,margin=.05,w=(1-margin*2-gap*(cols-1))/cols,h=(1-margin*2-gap*(rows-1))/rows;return{x:margin+(i%cols)*(w+gap),y:margin+Math.floor(i/cols)*(h+gap),w,h,photo_index:i};});
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(v))?Number(v):min));
 const percent=v=>Math.round(Number(v)*1000)/10;
 const refreshAndroidFrameCatalog=()=>{const area=document.getElementById('androidFrameCatalog');if(!area)return;let items=[];try{items=JSON.parse(native.listCustomerFrames?.()||'[]');}catch{}area.innerHTML=items.map(f=>`<div class="android-frame-catalog-item"><img src="${native.getCustomerFramePreview?.(f.name)||''}" alt=""><div><b>${esc(f.name)}</b><small>${Math.round(f.bytes/1024)} KB</small><div class="android-frame-catalog-actions"><button type="button" class="btn secondary small" data-use-frame="${esc(f.name)}">${f.active?'Aktif':'Gunakan'}</button><button type="button" class="btn secondary small" data-remove-frame="${esc(f.name)}">Hapus</button></div></div></div>`).join('')||'<p class="muted">Belum ada frame.</p>';area.querySelectorAll('[data-use-frame]').forEach(btn=>btn.onclick=()=>{if(native.selectCustomerFrame?.(btn.dataset.useFrame)===true){framePreview=native.getFramePreview?.()||'';$('#framePreview').src=framePreview;$('#framePreview').hidden=!framePreview;refreshAndroidFrameCatalog();}});area.querySelectorAll('[data-remove-frame]').forEach(btn=>btn.onclick=()=>{if(!confirm('Hapus frame '+btn.dataset.removeFrame+'?'))return;if(native.deleteCustomerFrame?.(btn.dataset.removeFrame)===true)refreshAndroidFrameCatalog();else toast('Frame aktif tidak dapat dihapus.');});};
 const draw=()=>{
  const preview=slots.map((s,i)=>`<div style="position:absolute;left:${percent(s.x)}%;top:${percent(s.y)}%;width:${percent(s.w)}%;height:${percent(s.h)}%;border:2px solid #35a7ff;background:#35a7ff22;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;text-shadow:0 1px 3px #000">${Number(s.photo_index)+1}</div>`).join('');
  const rows=slots.map((s,i)=>`<div class="android-slot-row" data-slot="${i}" style="border:1px solid var(--border-color,#ccd6e4);border-radius:10px;padding:10px;margin:8px 0"><b>Slot ${i+1}</b><div class="form-grid"><label class="field">Foto sumber<select data-slot-field="photo_index" data-index="${i}">${Array.from({length:8},(_,n)=>`<option value="${n}" ${Number(s.photo_index)===n?'selected':''}>Foto ${n+1}</option>`).join('')}</select></label>${[['x','X'],['y','Y'],['w','Lebar'],['h','Tinggi']].map(([key,label])=>`<label class="field">${label} (%)<input type="number" min="0" max="100" step="0.5" data-slot-field="${key}" data-index="${i}" value="${percent(s[key])}"></label>`).join('')}</div><button type="button" class="btn secondary small" data-remove-slot="${i}" ${slots.length<=1?'disabled':''}>Hapus Slot</button></div>`).join('');
  const editor=document.getElementById('androidFrameLayoutEditor');if(!editor)return;
  editor.innerHTML=`<div class="form-grid" style="align-items:start"><div><h4>Pratinjau Layout</h4><div style="position:relative;width:min(100%,320px);aspect-ratio:2/3;background:#18243a;border:1px solid #64748b;border-radius:10px;overflow:hidden">${preview}</div><small class="muted">Nomor dalam kotak menunjukkan foto sumber yang mengisi slot. Foto sumber yang sama boleh dipakai di beberapa slot.</small></div><div><h4>Pengaturan Slot Foto</h4><p class="muted">Atur posisi dan ukuran setiap slot dalam persen dari bidang hasil.</p>${rows}<button type="button" class="btn secondary" id="androidAddSlot" ${slots.length>=8?'disabled':''}>Tambah Slot</button><button type="button" class="btn" id="androidSaveLayout">Simpan Layout</button><div class="notice" id="androidLayoutStatus">Layout saat ini: ${slots.length} slot.</div></div></div>`;
  editor.querySelectorAll('[data-slot-field]').forEach(input=>input.addEventListener('change',()=>{
   const i=Number(input.dataset.index),key=input.dataset.slotField;if(!slots[i])return;
   if(key==='photo_index')slots[i][key]=clamp(input.value,0,7);
   else slots[i][key]=clamp(input.value,0,100)/100;
   if(key==='x')slots[i].x=Math.min(slots[i].x,1-slots[i].w);
   if(key==='y')slots[i].y=Math.min(slots[i].y,1-slots[i].h);
   if(key==='w')slots[i].w=Math.min(slots[i].w,1-slots[i].x);
   if(key==='h')slots[i].h=Math.min(slots[i].h,1-slots[i].y);
   draw();
  }));
  editor.querySelectorAll('[data-remove-slot]').forEach(button=>button.addEventListener('click',()=>{slots.splice(Number(button.dataset.removeSlot),1);draw();}));
  editor.querySelector('#androidAddSlot')?.addEventListener('click',()=>{if(slots.length>=8)return;const i=slots.length,cols=2,rows=Math.ceil((i+1)/cols),gap=.025,margin=.05,w=(1-margin*2-gap)/cols,h=(1-margin*2-gap*(rows-1))/rows;slots.push({x:margin+(i%cols)*(w+gap),y:margin+Math.floor(i/cols)*(h+gap),w,h,photo_index:i});draw();});
  editor.querySelector('#androidSaveLayout')?.addEventListener('click',()=>{settings.layoutSlots=slots.map(s=>({x:clamp(s.x,0,1),y:clamp(s.y,0,1),w:clamp(s.w,.01,1),h:clamp(s.h,.01,1),photo_index:clamp(s.photo_index,0,7)}));settings.photoCount=Math.max(1,...settings.layoutSlots.map(s=>s.photo_index+1));try{save();const status=document.getElementById('androidLayoutStatus');if(status)status.textContent='Layout '+slots.length+' slot berhasil disimpan.';}catch(e){toast('Gagal menyimpan layout: '+e.message);}});
 };
 display('frames',panel('Frame PNG & Penempatan Foto',`<p class="muted">Impor PNG transparan dari tablet. Atur posisi, ukuran, dan pemetaan foto sumber untuk setiap slot. Slot duplikat dapat memakai foto sumber yang sama.</p><div class="form-grid"><div class="field"><label>Impor frame PNG transparan</label><input id="frameFile" type="file" accept="image/png"><small>Ukuran maksimal 6 MB. Gunakan frame sesuai rasio hasil.</small></div></div><img class="android-frames-preview" id="framePreview" alt="Preview frame" ${framePreview?`src="${framePreview}"`:'hidden'}><div id="frameStatus" class="notice">Frame sebelumnya, jika ada, tetap tersimpan secara lokal.</div><h4>Katalog Frame Pelanggan</h4><div id="androidFrameCatalog" class="android-frame-catalog"></div><div id="androidFrameLayoutEditor" style="margin-top:16px"></div>`));
 $('#frameFile').onchange=()=>{const file=$('#frameFile').files?.[0];if(!file)return;if(file.type!=='image/png'||file.size>6*1024*1024){toast('Pilih PNG maksimal 6 MB.');return;}const r=new FileReader();r.onload=()=>{framePreview=String(r.result);const name=file.name.replace(/\\.png$/i,'').replace(/[^a-zA-Z0-9 _-]/g,'').trim().slice(0,40)||('Frame '+(Date.now()%100000));if(native.addCustomerFrame?.(name,framePreview)!==true){toast('Gagal menyimpan: maksimal 12 frame, 6 MB per frame, total 48 MB.');return;}native.selectCustomerFrame?.(name);$('#framePreview').src=framePreview;$('#framePreview').hidden=false;$('#frameStatus').textContent='Frame '+name+' disimpan dan aktif.';refreshAndroidFrameCatalog();};r.readAsDataURL(file);};
 draw();refreshAndroidFrameCatalog();
}
function appearance(){
 const items=Array.isArray(settings.galleryImages)?settings.galleryImages:[];
 display('appearance',panel('Tampilan & Tema',`<p class="muted">Ubah judul dan warna Dashboard. Tambahkan foto contoh sendiri; maksimal 4 foto tersimpan lokal di tablet.</p><div class="form-grid"><div class="field"><label for="dashboardTitle">Judul Dashboard</label><input id="dashboardTitle" value="${esc(settings.dashboardTitle)}" maxlength="60"></div><div class="field"><label>Warna tombol utama</label><input id="dashboardAccent" type="color" value="${esc(settings.dashboardAccent)}"></div><div class="field"><label>Warna panel kamera</label><input id="dashboardSurface" type="color" value="${esc(settings.dashboardSurface)}"></div><div class="field"><label>Warna teks tombol</label><input id="dashboardInk" type="color" value="${esc(settings.dashboardInk)}"></div></div><div class="android-settings-section"><h4>Galeri Foto Dashboard</h4><div class="field"><label><input id="showGallery" type="checkbox" ${settings.showGallery?'checked':''}> Tampilkan galeri pada Dashboard</label></div><div class="field"><label for="galleryUpload">Tambah Foto Contoh (JPG / PNG / WebP)</label><input id="galleryUpload" type="file" accept="image/jpeg,image/png,image/webp"><small>Foto dikompresi untuk galeri, disimpan hanya pada tablet; tidak dikirim ke Cloud.</small></div><div class="android-gallery-manage">${items.map((im,i)=>`<img src="${im}" alt="Foto contoh ${i+1}" loading="lazy">`).join('')||'<p class="muted">Belum ada foto contoh.</p>'}</div><div class="android-action-row"><button class="btn secondary" id="clearGallery">Kosongkan Galeri</button></div></div><div class="android-action-row"><button class="btn" id="saveAppearance">Simpan Tampilan</button><button class="btn secondary" id="viewDashboard">Lihat Dashboard</button></div>`));
 $('#saveAppearance').onclick=()=>{settings.dashboardTitle=$('#dashboardTitle').value.slice(0,60);settings.dashboardAccent=$('#dashboardAccent').value;settings.dashboardSurface=$('#dashboardSurface').value;settings.dashboardInk=$('#dashboardInk').value;settings.showGallery=$('#showGallery').checked;try{save();toast('Tampilan disimpan.');}catch(e){toast('Penyimpanan tablet penuh: hapus beberapa foto galeri.');}};
 $('#clearGallery').onclick=()=>{settings.galleryImages=[];save();appearance();};
 $('#viewDashboard').onclick=dashboard;
 $('#galleryUpload').onchange=async()=>{
  const f=$('#galleryUpload').files?.[0];if(!f)return;
  if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>8*1024*1024){toast('Gunakan JPG, PNG atau WebP maksimal 8 MB.');return;}
  const url=URL.createObjectURL(f),im=new Image();
  try{
   await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=reject;im.src=url;});
   const k=Math.min(1,840/im.naturalWidth,520/im.naturalHeight),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(im.naturalWidth*k));canvas.height=Math.max(1,Math.round(im.naturalHeight*k));
   canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL('image/jpeg',0.72);
   if(data.length>450000)throw Error('Gambar terlalu besar setelah dikompresi');
   const before=Array.isArray(settings.galleryImages)?settings.galleryImages.slice():[];
   settings.galleryImages=[...before,data].slice(-4);
   try{save();appearance();}catch(e){settings.galleryImages=before;toast('Penyimpanan galeri penuh. Kosongkan beberapa foto dahulu.');}
  }catch(e){toast('Gagal menyiapkan foto galeri: '+e.message);}
  finally{URL.revokeObjectURL(url);}
 };
}
function sessionSettings(){
 display('sessionSettings',panel('Pengaturan Sesi',`<p class="muted">Atur alur booth Android. Live Photo dan cetak langsung Windows belum tersedia.</p><div class="android-settings-section"><h4>Urutan & Jumlah Foto</h4><div class="form-grid"><div class="field"><label for="photoCount">Jumlah foto per sesi</label><select id="photoCount">${[1,2,3,4,5,6,8].map(n=>`<option value="${n}" ${Number(settings.photoCount||3)===n?'selected':''}>${n} foto</option>`).join('')}</select><small>Foto diambil berurutan melalui kamera Android. Tiap hasil disimpan ke galeri.</small></div></div></div><div class="android-settings-section"><h4>Mode yang Ditampilkan</h4><div class="form-grid"><div class="field"><label><input id="enablePhoto" type="checkbox" ${settings.enablePhotoMode?'checked':''}> Aktifkan PHOTO</label></div><div class="field"><label><input id="enableVideo" type="checkbox" ${settings.enableVideoMode?'checked':''}> Aktifkan VIDEO</label></div></div></div><div class="android-settings-section"><h4>Countdown & Hasil</h4><div class="form-grid"><div class="field"><label for="defaultCountdown">Countdown Foto / Video</label><select id="defaultCountdown">${[0,3,5,10].map(n=>`<option value="${n}" ${Number(settings.countdown)===n?'selected':''}>${n===0?'Tanpa countdown':n+' detik'}</option>`).join('')}</select></div>${qualityFields()}<div class="field"><label><input id="retakeEnabled" type="checkbox" ${settings.retakeEnabled!==false?'checked':''}> Izinkan Retake Foto</label><small>Jika dinonaktifkan, tombol ulangi foto tidak ditampilkan selama sesi maupun pada hasil akhir.</small></div></div></div><div class="android-action-row"><button class="btn" id="saveSession">Simpan Pengaturan Sesi</button><button class="btn secondary" id="goGeneral">Pengaturan Umum</button></div>`));
 $('#saveSession').onclick=()=>{settings.enablePhotoMode=$('#enablePhoto').checked;settings.enableVideoMode=$('#enableVideo').checked;settings.photoCount=Math.min(8,Math.max(1,Number($('#photoCount').value)||3));settings.retakeEnabled=$('#retakeEnabled').checked;saveCaptureOptions();};$('#goGeneral').onclick=generalSettings;
}
function archive(){
 const pending=Number(status().pending||0);
 display('archive',panel('Arsip Sesi',`<p class="muted">Katalog foto dan video KACA.ID dari folder <b>Pictures/KACA-ID</b> dan <b>Movies/KACA-ID</b>. Foto asli, hasil berbingkai, dan rekaman video tetap tersimpan di tablet. Sesi menunggu Cloud: <b>${pending}</b>.</p><div class="android-action-row"><button class="btn secondary" id="archiveAll">Semua Media</button><button class="btn secondary" id="archiveOriginals">Foto Asli</button><button class="btn secondary" id="archiveResults">Hasil Frame</button><button class="btn secondary" id="archiveVideos">Video</button><button class="btn secondary" id="archiveRefresh">Muat Ulang</button></div><div class="android-action-row"><button class="btn" id="syncSessions">Sinkronkan Cloud</button><button class="btn secondary" id="openGallery">Galeri Android</button>${lastPhoto?'<button class="btn secondary" id="sharePhoto">Bagikan Hasil Terakhir</button>':''}</div><div id="archiveStatus" class="notice">Memuat katalog media…</div><div id="archiveItems" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:12px;margin-top:14px"></div>${lastPhoto?`<img style="max-height:260px;max-width:100%;object-fit:contain;margin-top:16px" src="${lastPhoto}" alt="Hasil terakhir">`:''}`));
 let current='all';
 const load=(filter)=>{
  current=filter;
  const statusEl=$('#archiveStatus'),grid=$('#archiveItems');
  if(statusEl)statusEl.textContent='Membaca foto dan video dari penyimpanan tablet…';
  if(grid)grid.innerHTML='';
  try{
   if(typeof native.listGallery!=='function')throw Error('Bridge katalog belum tersedia. Perbarui APK.');
   const response=JSON.parse(native.listGallery(filter)||'{}');
   if(!response.ok)throw Error(response.error||'Penyimpanan tidak dapat dibaca.');
   const items=Array.isArray(response.items)?response.items:[];
   if(statusEl)statusEl.textContent=items.length?`Menampilkan ${items.length} media terbaru (maksimal 60).`:'Belum ada media pada kategori ini.';
   if(!grid)return;
   grid.innerHTML=items.map((item,i)=>{
    const video=item.mediaType==='video';
    const kind=video?'Video':'Foto';
    const folderLabel=video?'Rekaman video':((item.folder||'').includes('/Originals/')?'Foto asli':'Hasil frame');
    return `<article style="min-width:0;border:1px solid var(--border-color,#dbe3ef);border-radius:12px;padding:8px;background:var(--panel-bg,#fff)"><div style="position:relative"><button type="button" class="archive-view" aria-label="Buka ${kind}" style="display:block;width:100%;padding:0;border:0;background:transparent;cursor:pointer"><img src="${item.thumbnail||''}" alt="${kind} ${i+1}" style="width:100%;height:145px;object-fit:contain;background:#101b2d;border-radius:8px"></button>${video?'<span style="position:absolute;left:8px;bottom:8px;background:#102b50;color:white;border-radius:6px;padding:3px 7px;font-size:11px">▶ VIDEO</span>':''}</div><div style="font-size:12px;font-weight:600;overflow-wrap:anywhere;margin-top:7px">${esc(item.name||kind+' KACA.ID')}</div><small class="muted">${folderLabel} · ${item.date?esc(new Date(Number(item.date)*1000).toLocaleString('id-ID')):'Tanggal tidak tersedia'}</small>${video?'<button type="button" class="btn archive-play" style="width:100%;margin-top:8px">Putar Video</button>':'<button type="button" class="btn archive-print" style="width:100%;margin-top:8px">Cetak Foto</button>'}<button type="button" class="btn secondary archive-share" data-uri="${esc(item.uri||'')}" style="width:100%;margin-top:8px">Bagikan ${kind}</button></article>`;
   }).join('');
   grid.querySelectorAll('.archive-share').forEach(button=>button.addEventListener('click',()=>native.shareGalleryItem(button.dataset.uri||'')));
   grid.querySelectorAll('.archive-view').forEach(button=>button.addEventListener('click',()=>{const uri=button.closest('article')?.querySelector('.archive-share')?.dataset.uri||'';if(uri)native.openGalleryItem(uri,false);}));
   grid.querySelectorAll('.archive-print').forEach(button=>button.addEventListener('click',()=>{const uri=button.closest('article')?.querySelector('.archive-share')?.dataset.uri||'';if(uri&&typeof native.printGalleryItem==='function')native.printGalleryItem(uri,settings.printPaper||'4R',settings.printFit||'fit');else if(typeof native.printGalleryItem!=='function')alert('Fitur cetak arsip memerlukan APK terbaru.');}));
   grid.querySelectorAll('.archive-play').forEach(button=>button.addEventListener('click',()=>{const card=button.closest('article');const share=card?.querySelector('.archive-share');const item=items.find(x=>x.uri===share?.dataset.uri);if(item)native.openGalleryItem(item.uri,true);}));
  }catch(error){if(statusEl)statusEl.textContent='Katalog gagal dimuat: '+error.message;}
 };
 $('#archiveAll').onclick=()=>load('all');
 $('#archiveOriginals').onclick=()=>load('originals');
 $('#archiveResults').onclick=()=>load('results');
 $('#archiveVideos').onclick=()=>load('videos');
 $('#archiveRefresh').onclick=()=>load(current);
 $('#syncSessions').onclick=()=>native.sync();
 $('#openGallery').onclick=()=>native.openGallery();
 $('#sharePhoto')?.addEventListener('click',()=>native.shareLastPhoto());
 load('all');
}
function saveNativeOptions(){
 if(typeof native.configure==='function')native.configure(JSON.stringify({jpegQuality:settings.jpegQuality,videoDuration:settings.videoDuration}));
}
function qualityFields(){
 return `<div class="field"><label for="jpegQuality">Kualitas JPEG hasil foto</label><select id="jpegQuality">${[70,80,90,95,100].map(n=>`<option value="${n}" ${Number(settings.jpegQuality)===n?'selected':''}>${n}%${n===95?' (disarankan)':''}</option>`).join('')}</select><small>Mengatur kompresi hasil foto Android, bukan resolusi DSLR.</small></div><div class="field"><label for="videoDuration">Durasi maksimal video</label><select id="videoDuration">${[15,30,60,120,180].map(n=>`<option value="${n}" ${Number(settings.videoDuration)===n?'selected':''}>${n} detik</option>`).join('')}</select><small>Kamera bawaan Android dapat menerapkan batasnya sendiri.</small></div>`;
}
function cameraFields(){
 return `<div class="field"><label for="cameraFacing">Kamera preview</label><select id="cameraFacing"><option value="user" ${settings.cameraFacing==='user'?'selected':''}>Depan</option><option value="environment" ${settings.cameraFacing==='environment'?'selected':''}>Belakang</option></select><small>Untuk preview WebView; kamera foto dikendalikan aplikasi kamera Android.</small></div><div class="field"><label><input type="checkbox" id="mirrorPreview" ${settings.mirrorPreview?'checked':''}> Mirror preview</label><small>Hasil JPEG tidak ikut dibalik.</small></div>`;
}
function saveCaptureOptions(){
 const q=$('#jpegQuality'),v=$('#videoDuration'),f=$('#cameraFacing'),m=$('#mirrorPreview'),t=$('#defaultCountdown');
 if(q)settings.jpegQuality=Number(q.value);
 if(v)settings.videoDuration=Number(v.value);
 if(f)settings.cameraFacing=f.value;
 if(m)settings.mirrorPreview=m.checked;
 if(t)settings.countdown=Number(t.value);
 save();saveNativeOptions();toast('Pengaturan disimpan pada tablet ini.');
}
function androidPlayAudio(key,n){
 if(settings.soundEnabled===false||settings[key+'Enabled']===false)return;
 const source=settings[key+'Custom'];
 const vol=Math.max(0,Math.min(1,Number(settings.soundVolume??65)/100));
 if(typeof source==='string'&&source.startsWith('data:audio/')){
  try{const audio=new Audio(source);audio.volume=vol;void audio.play().catch(()=>{});return;}catch{}
 }
 if(key==='countdown'&&settings.countdownMode==='voice'){
  try{if(window.speechSynthesis&&window.SpeechSynthesisUtterance){const utterance=new SpeechSynthesisUtterance(String(n));utterance.lang='id-ID';utterance.volume=vol;window.speechSynthesis.cancel();window.speechSynthesis.speak(utterance);return;}}catch{}
 }
 try{
  const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  const ctx=window.kacaAndroidAudioContext||(window.kacaAndroidAudioContext=new C());
  if(ctx.state==='suspended')void ctx.resume();
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type=key==='shutter'?'square':'sine';osc.frequency.value=key==='shutter'?260:880;
  gain.gain.setValueAtTime(Math.max(.0001,vol*.12),ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.14);
  osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.15);
 }catch(e){console.warn('Audio Android tidak tersedia',e);}
}
function androidAudioPane(){
 return `<div class="android-settings-section"><h4>Countdown & Cekrek</h4><p class="muted">Aktifkan suara atau gunakan audio custom MP3/WAV/OGG pendek (maks. 400 KB). File custom disimpan lokal di tablet dan dapat digunakan offline.</p>
  <label class="frame-enable-check"><input type="checkbox" id="androidSoundEnabled" ${settings.soundEnabled!==false?'checked':''}> Aktifkan suara aplikasi</label>
  <div class="form-grid"><div class="field"><label><input type="checkbox" id="androidCountdownEnabled" ${settings.countdownEnabled!==false?'checked':''}> Suara hitung mundur</label><select id="androidCountdownMode"><option value="voice" ${settings.countdownMode!=='beep'?'selected':''}>Suara angka bahasa Indonesia (jika tersedia)</option><option value="beep" ${settings.countdownMode==='beep'?'selected':''}>Beep</option></select><label>Audio countdown custom</label><input id="androidCountdownFile" type="file" accept="audio/*"><button class="btn secondary" id="androidTestCount" type="button">Uji Countdown</button></div>
  <div class="field"><label><input type="checkbox" id="androidShutterEnabled" ${settings.shutterEnabled!==false?'checked':''}> Suara cekrek</label><label>Audio cekrek custom</label><input id="androidShutterFile" type="file" accept="audio/*"><button class="btn secondary" id="androidTestShutter" type="button">Uji Cekrek</button></div>
  <div class="field"><label>Volume</label><input type="range" min="0" max="100" step="5" id="androidSoundVolume" value="${Number(settings.soundVolume??65)}"></div></div>
  <div class="android-action-row"><button class="btn" id="androidSaveAudio" type="button">Simpan Suara</button><button class="btn secondary" id="androidClearAudio" type="button">Hapus Custom</button></div><p id="androidAudioStatus" class="muted">Suara bawaan diputar melalui speaker tablet; audio tidak digabungkan ke file video.</p></div>`;
}
function bindAndroidAudio(){
 const q=id=>document.getElementById(id);
 const draft={countdownCustom:settings.countdownCustom||'',shutterCustom:settings.shutterCustom||''};
 const apply=()=>{settings.soundEnabled=q('androidSoundEnabled').checked;settings.countdownEnabled=q('androidCountdownEnabled').checked;settings.shutterEnabled=q('androidShutterEnabled').checked;settings.countdownMode=q('androidCountdownMode').value;settings.soundVolume=Number(q('androidSoundVolume').value);};
 const status=q('androidAudioStatus');
 for(const [id,key] of [['androidCountdownFile','countdownCustom'],['androidShutterFile','shutterCustom']]){
  q(id).onchange=()=>{
   const file=q(id).files?.[0];if(!file)return;
   if(!/^audio\/(mpeg|mp3|wav|x-wav|ogg|webm)$/i.test(file.type||'')||file.size>400000){status.textContent='Gunakan MP3/WAV/OGG/WebM maksimal 400 KB.';q(id).value='';return;}
   const read=new FileReader();read.onload=()=>{draft[key]=String(read.result);status.textContent='Audio dipilih. Tekan Simpan Suara.';};read.onerror=()=>status.textContent='Audio gagal dibaca.';read.readAsDataURL(file);
  };
 }
 q('androidTestCount').onclick=()=>{apply();settings.countdownCustom=draft.countdownCustom;androidPlayAudio('countdown',3);};
 q('androidTestShutter').onclick=()=>{apply();settings.shutterCustom=draft.shutterCustom;androidPlayAudio('shutter',0);};
 q('androidSaveAudio').onclick=()=>{apply();settings.countdownCustom=draft.countdownCustom;settings.shutterCustom=draft.shutterCustom;try{save();status.textContent='Pengaturan suara berhasil disimpan.';}catch(e){status.textContent='Penyimpanan penuh. Pilih file audio lebih kecil.';}};
 q('androidClearAudio').onclick=()=>{draft.countdownCustom='';draft.shutterCustom='';settings.countdownCustom='';settings.shutterCustom='';try{save();status.textContent='Audio custom dihapus; suara bawaan kembali digunakan.';}catch(e){status.textContent=e.message;}};
}
function androidPrinterFields(){
 const paper=settings.printPaper||'4R',fit=settings.printFit||'fit';
 return `<div class="android-settings-section"><h4>Printer & Kertas Foto</h4><p class="muted">Printer dipilih melalui dialog Cetak Android. Tidak semua printer mendukung ukuran khusus.</p><div class="form-grid"><div class="field"><label>Ukuran kertas</label><select id="androidPaper"><option value="4R" ${paper==='4R'?'selected':''}>4R · 4 × 6 inci</option><option value="2R" ${paper==='2R'?'selected':''}>2R standar · 2,5 × 3,5 inci</option><option value="2R_STRIP" ${paper==='2R_STRIP'?'selected':''}>2R Strip · 2 × 6 inci</option></select></div><div class="field"><label>Posisi gambar</label><select id="androidPrintFit"><option value="fit" ${fit==='fit'?'selected':''}>Fit · seluruh foto terlihat</option><option value="fill" ${fit==='fill'?'selected':''}>Fill · crop tepi</option></select></div></div><div class="android-action-row"><button class="btn" id="androidPrintNow">Cetak Foto Terakhir</button><button class="btn secondary" id="androidPrinterScan">Periksa Layanan Printer</button><button class="btn secondary" id="androidPrintSettings">Pengaturan Printer Sistem</button></div><div id="androidPrinterReport" class="android-device-report" role="status">Pencetakan memerlukan Print Service yang sesuai dengan printer Anda.</div></div>`;
}
function bindAndroidPrinter(){
 const q=id=>document.getElementById(id);
 const persist=()=>{settings.printPaper=q('androidPaper').value;settings.printFit=q('androidPrintFit').value;save();};
 q('androidPaper')?.addEventListener('change',persist);q('androidPrintFit')?.addEventListener('change',persist);
 q('androidPrintNow')?.addEventListener('click',()=>{persist();native.printLastPhoto(settings.printPaper,settings.printFit);});
 q('androidPrinterScan')?.addEventListener('click',()=>{
  try{const d=JSON.parse(native.printerServices()),names=d.services||[];q('androidPrinterReport').innerHTML=`<b>${d.available?'Fitur Print Android tersedia':'Print Android tidak tersedia'}</b><p>${names.length?'Layanan cetak terpasang: '+names.map(esc).join(', '):'Belum terdeteksi layanan cetak tambahan.'}</p><small>${esc(d.note||d.error||'Printer fisik akan dicari dari dialog cetak.')}</small>`;const attached=Array.isArray(d.usbPrinters)?d.usbPrinters:[];if(attached.length){const note=document.createElement('p');note.textContent='Printer USB terdeteksi: '+attached.map(p=>(p.name||'Printer USB')+' ['+p.vendorId+':'+p.productId+']').join(', ')+'. Cetak tetap memerlukan Print Service Android yang mendukung model printer.';q('androidPrinterReport').append(note);}}
  catch(e){q('androidPrinterReport').textContent='Gagal membaca layanan cetak: '+e.message;}
 });
 q('androidPrintSettings')?.addEventListener('click',()=>native.openPrintSettings());
}
function androidHardwareFields(){
 return `<div class="android-settings-section"><h4>Deteksi Kamera & DSLR USB</h4><p class="muted">Memeriksa kamera Camera2 dan kamera PTP/UVC yang terhubung melalui USB OTG. Pemotretan JPEG lewat PTP standar kini dapat diuji bila kamera mendukung. Live View dan RAW vendor masih belum tersedia.</p><button class="btn secondary" id="androidCameraScan">Deteksi Kamera & USB</button><div class="android-device-report" id="androidCameraReport" role="status">Tekan tombol deteksi untuk membaca perangkat yang tersambung.</div></div>`;
}
function scanAndroidHardware(){
 const target=document.getElementById('androidCameraReport');if(!target)return;
 try{
 const d=JSON.parse(native.scanDevices());const cameras=d.cameras||[],usb=d.usb||[];
 const rows=(items,fn)=>items.length?items.map(fn).join(''):'<p class="muted">Belum ada perangkat.</p>';
 target.innerHTML=`<div class="android-device-grid"><section><b>Kamera Android / Camera2</b>${rows(cameras,x=>`<div class="android-device-row">${esc(x.type||'Kamera')}<small>ID ${esc(x.id)}</small></div>`)}</section><section><b>Kamera USB / DSLR PTP</b>${rows(usb,x=>`<div class="android-device-row">${esc(x.name||'USB Camera')}<small>${esc(x.type||'USB')} · ${esc(x.vendorId||'')}:${esc(x.productId||'')}</small></div>`)}</section></div><p class="muted">Pemotretan JPEG melalui PTP standar sekarang dapat diuji. Live View, RAW khusus, dan kontrol profesional membutuhkan protokol vendor yang sesuai. Webcam UVC hanya dapat digunakan bila didukung Android Camera2.</p>`;

 const ptpList=usb.filter(x=>x.ptpCompatible&&Number.isInteger(Number(x.deviceId)));
 if(ptpList.length){
   const section=document.createElement('div');section.className='android-action-row';
   const select=document.createElement('select');select.id='kacaPtpDeviceId';
   for(const cam of ptpList){
     const option=document.createElement('option');option.value=String(Number(cam.deviceId));
     option.textContent=(cam.name||'Kamera PTP')+' ('+(cam.vendorId||'?')+':'+(cam.productId||'?')+')';
     select.append(option);
   }
   const probe=document.createElement('button');probe.className='btn secondary';probe.type='button';probe.textContent='Uji Koneksi PTP';
   const shoot=document.createElement('button');shoot.className='btn';shoot.type='button';shoot.textContent='Ambil Foto DSLR';
   probe.onclick=()=>native.probeUsbPtp(Number(select.value));
   shoot.onclick=()=>native.captureUsbPtp(Number(select.value));
   section.append(select,probe,shoot);target.append(section);
 }
 }catch(e){target.textContent='Deteksi kamera gagal: '+e.message;}
}
function androidPrinters(){
 display('printers',panel('Printer & Kertas Foto',androidPrinterFields()));
 bindAndroidPrinter();
}
function enhanceGeneralAndroid(){
 const shell=document.querySelector('#content .android-settings');if(!shell)return;
 const cards=Array.from(shell.children).filter(el=>el.classList.contains('panel'));if(cards.length<2)return;
 const old=cards[0],cloud=cards[1];
 const groups=Array.from(old.querySelectorAll('.android-settings-section'));
 const action=old.querySelector('.android-action-row');
 const mk=(type,title)=>{const pane=document.createElement('section');pane.className='android-settings-pane';pane.dataset.androidPane=type;pane.innerHTML=`<h3>${title}</h3>`;return pane;};
 const camera=mk('camera','Kamera & Video'),session=mk('session','Sesi & Penyimpanan'),printer=mk('print','Printer & Kertas'),sound=mk('sound','Suara Sesi'),sharing=mk('cloud','Cloud & Akun');
 if(groups[0])camera.append(groups[0]);
 camera.insertAdjacentHTML('beforeend',androidHardwareFields());
 if(groups[1])session.append(groups[1]);
 if(action)session.append(action);
 printer.insertAdjacentHTML('beforeend',androidPrinterFields());
 sound.insertAdjacentHTML('beforeend',androidAudioPane());
 sharing.append(cloud);
 const tabs=document.createElement('nav');tabs.className='android-settings-tabs';tabs.setAttribute('aria-label','Kategori pengaturan');tabs.innerHTML=[['camera','Kamera & USB'],['session','Sesi'],['print','Printer & Kertas'],['sound','Suara'],['cloud','Cloud & Akun']].map(([key,title])=>`<button type="button" class="android-settings-tab" data-android-tab="${key}">${title}</button>`).join('');
 const intro=document.createElement('div');intro.className='android-settings-intro';intro.innerHTML='<div class="eyebrow2">KACA.ID / OPERATOR</div><h3>Pengaturan Umum</h3><p class="muted">Pilih kategori; seluruh form dapat digulir pada portrait dan landscape.</p>';
 shell.replaceChildren(intro,tabs,camera,session,printer,sound,sharing);
 const selected=settings.androidSettingsTab||'camera';
 const choose=key=>{settings.androidSettingsTab=key;for(const pane of [camera,session,printer,sound,sharing])pane.hidden=pane.dataset.androidPane!==key;tabs.querySelectorAll('button').forEach(btn=>{btn.classList.toggle('active',btn.dataset.androidTab===key);btn.setAttribute('aria-selected',String(btn.dataset.androidTab===key));});const m=document.querySelector('.main');if(m)m.scrollTop=0;};
 tabs.querySelectorAll('button').forEach(b=>b.onclick=()=>choose(b.dataset.androidTab));
 choose(['camera','session','print','sound','cloud'].includes(selected)?selected:'camera');
 document.getElementById('androidCameraScan')?.addEventListener('click',scanAndroidHardware);
 bindAndroidPrinter();
 bindAndroidAudio();
}
function enhanceNativeDevices(){
 const content=document.getElementById('content');if(!content)return;
 content.querySelector('.panel')?.insertAdjacentHTML('beforeend',androidHardwareFields());
 document.getElementById('androidCameraScan')?.addEventListener('click',scanAndroidHardware);
 scanAndroidHardware();
}
function enhanceNativeOutput(){
 const content=document.getElementById('content');if(!content)return;
 content.querySelector('.panel')?.insertAdjacentHTML('beforeend',androidPrinterFields());
 bindAndroidPrinter();
}
function generalSettings(){
 display('generalSettings',`<div class="android-settings"><div class="panel"><div class="eyebrow2">KACA.ID / ANDROID TABLET</div><h3>Pengaturan Umum</h3><p class="muted">Pengaturan disusun seperti Windows, tetapi hanya fungsi Android yang tersedia yang bisa diubah.</p><div class="android-settings-section"><h4>Kamera & Video</h4><div class="form-grid">${cameraFields()}${qualityFields()}</div></div><div class="android-settings-section"><h4>Sesi & Penyimpanan</h4><div class="form-grid"><div class="field"><label for="defaultCountdown">Countdown standar</label><select id="defaultCountdown">${[0,3,5,10].map(n=>`<option value="${n}" ${Number(settings.countdown)===n?'selected':''}>${n===0?'Tanpa countdown':n+' detik'}</option>`).join('')}</select></div><div class="field"><label>Lokasi hasil</label><div class="android-readonly">Pictures/KACA-ID · Movies/KACA-ID</div><small>Dikelola Android MediaStore, belum dapat diubah.</small></div></div></div><div class="android-action-row"><button class="btn" id="saveGeneral">Simpan Pengaturan</button><button class="btn secondary" id="goSessionSettings">Pengaturan Sesi</button><button class="btn secondary" id="goTheme">Tampilan & Tema</button></div></div><div class="panel"><h3>Cloud, Lisensi & Berbagi</h3><p class="muted">Sinkronisasi Cloud mengirim metadata sesi; foto asli tetap di tablet. WhatsApp Fonnte, unggah Drive otomatis, dan cetak desktop belum tersedia pada Android.</p><div class="android-action-row"><button class="btn secondary" id="goCloud">Cloud Control</button><button class="btn secondary" id="goLic">Lisensi KACA.ID</button></div></div></div>`);
 $('#saveGeneral').onclick=saveCaptureOptions;$('#goSessionSettings').onclick=sessionSettings;$('#goTheme').onclick=appearance;$('#goCloud').onclick=cloudControl;$('#goLic').onclick=license;enhanceGeneralAndroid();
}
function devices(){
 display('devices',panel('Perangkat & Kamera',`<p class="muted">Pengaturan kamera preview tablet. Saat foto diambil, aplikasi kamera perangkat dapat menggunakan kamera pilihannya sendiri.</p><div class="form-grid">${cameraFields()}</div><div class="android-action-row"><button class="btn" id="saveCamera">Simpan Kamera Preview</button><button class="btn secondary" id="testCamera">Uji Capture Studio</button></div><div class="android-note">PTP JPEG standar dapat diuji lewat USB. Live View, RAW, ISO profesional dan Canon EDSDK khusus masih memerlukan implementasi vendor.</div>`));
 $('#saveCamera').onclick=saveCaptureOptions;$('#testCamera').onclick=()=>capture();enhanceNativeDevices();
}
function outputSettings(){
 display('output',panel('Hasil Foto & Cetak',`<p class="muted">Foto disimpan melalui galeri Android. Kualitas JPEG diterapkan mulai sesi berikutnya.</p><div class="form-grid">${qualityFields()}</div><div class="android-action-row"><button class="btn" id="saveOutput">Simpan Kualitas</button><button class="btn secondary" id="openResults">Buka Arsip</button></div><div class="android-note">Cetak printer Windows, QR Google Drive dalam frame dan rendering Live Photo WEBM belum tersedia di APK Android.</div>`));
 $('#saveOutput').onclick=saveCaptureOptions;$('#openResults').onclick=archive;enhanceNativeOutput();
}
function setup(){
 const st=status();
 display('setup',panel('Setup Wizard Android',`<p class="muted">Konfigurasi perangkat sebelum memulai sesi booth.</p><div class="android-setup-list"><div><b>1. Lisensi</b><small>${esc(st.message||'Belum diperiksa')}</small><button class="btn secondary" id="setupLicense">Aktivasi</button></div><div><b>2. Frame PNG</b><small>Unggah frame transparan milik pelanggan.</small><button class="btn secondary" id="setupFrame">Frame & Layout</button></div><div><b>3. Kamera & Kualitas</b><small>Preview depan/belakang, mirror, kualitas hasil.</small><button class="btn secondary" id="setupCamera">Pengaturan Umum</button></div><div><b>4. Mode Sesi</b><small>PHOTO, VIDEO, countdown, dan durasi.</small><button class="btn secondary" id="setupSession">Pengaturan Sesi</button></div></div>`));
 $('#setupLicense').onclick=license;$('#setupFrame').onclick=frames;$('#setupCamera').onclick=generalSettings;$('#setupSession').onclick=sessionSettings;
}
function generic(name){const descriptions={events:'Pengaturan event Windows memerlukan penyimpanan event yang terpisah; porting lengkap masih berjalan.',filters:'Filter live OpenCV Windows belum dibawa ke Android; foto Android tersimpan tanpa filter desktop.',output:'File hasil disimpan di galeri tablet. Fitur printer Windows belum didukung.',printers:'Printer driver Windows dan Canon EDSDK tidak dapat dijalankan sebagai driver Android.',devices:'Kamera tablet dapat dipakai. Kamera DSLR membutuhkan SDK Android dari vendor perangkat.',voucher:'Voucher Cloud dan diskon perangkat belum selesai dipindahkan ke Android.',payment:'Konfigurasi QRIS belum terintegrasi ke Android beta.',generalSettings:'Pengaturan kamera dan kualitas desktop menggunakan backend Python; port Android sedang dikembangkan.',setup:'Upload frame, aktifkan lisensi, lalu mulai PHOTO melalui menu Capture Studio.'};display(name,panel(esc(titles[name]||name),`<div class="android-note">${esc(descriptions[name]||'Fitur Android ini masih dalam pengembangan.')} Tidak ada fitur simulasi yang dianggap sebagai proses berhasil.</div><div class="android-action-row"><button class="btn" id="goFrames">Frame & Layout</button><button class="btn secondary" id="goLicense">Lisensi</button></div>`));$('#goFrames').onclick=frames;$('#goLicense').onclick=license;}
function go(p){switch(p){case 'printers':return androidPrinters();case 'dashboard':return dashboard();case 'license':return license();case 'cloudControl':return cloudControl();case 'capture':return capture();case 'videoCapture':return capture(true);case 'frames':return frames();case 'appearance':return appearance();case 'sessionSettings':return sessionSettings();case 'generalSettings':return generalSettings();case 'devices':return devices();case 'setup':return setup();case 'output':return outputSettings();case 'archive':return archive();default:return generic(p);}}
function retakeSessionPhoto(){
 if(settings.retakeEnabled===false){toast('Retake dinonaktifkan pada Pengaturan Sesi.');return;}
 if(!photoSession||!photoSession.photos.length){toast('Belum ada foto sesi yang bisa diulang.');return;}
 if(photoSession.retakePending)return;
 if(typeof native?.discardLastPhoto!=='function'){toast('Fitur retake memerlukan APK Android terbaru.');return;}
 photoSession.retakePending=true;
 native.discardLastPhoto();
}

function androidSessionPhotoSources(){
 const configured=Array.isArray(settings.layoutSlots)?settings.layoutSlots:[];
 if(!configured.length)return Array.from({length:Math.min(8,Math.max(1,Number(settings.photoCount)||3))},(_,i)=>i);
 const indexes=[...new Set(configured.map((slot,i)=>{const n=Number(slot.photo_index);return Number.isInteger(n)&&n>=0?n:i;}))].sort((a,b)=>a-b);
 return indexes.length?indexes.slice(0,8):[0];
}
function androidSessionLayout(){
 const count=photoSession?.photos?.length||0;
 const configured=Array.isArray(settings.layoutSlots)?settings.layoutSlots:[];
 const sourceIndexes=androidSessionPhotoSources();
 if(configured.length&&sourceIndexes.length<=count){
  return configured.map((slot,i)=>{
   const source=Number.isInteger(Number(slot.photo_index))&&Number(slot.photo_index)>=0?Number(slot.photo_index):i;
   const selected=Number(photoSession?.slotSources?.[i]??sourceIndexes.indexOf(source));
   const photoIndex=Number.isInteger(selected)?Math.max(0,Math.min(Math.max(0,count-1),selected)):0;
   return {x:Number(slot.x)||0,y:Number(slot.y)||0,w:Number(slot.w)||1,h:Number(slot.h)||1,photo_index:photoIndex};
  });
 }
 const cols=count===1?1:2,rows=Math.ceil(count/cols),gap=.025,margin=.05,w=(1-margin*2-gap*(cols-1))/cols,h=(1-margin*2-gap*(rows-1))/rows;
 return Array.from({length:count},(_,i)=>({x:margin+(i%cols)*(w+gap),y:margin+Math.floor(i/cols)*(h+gap),w,h,photo_index:i}));
}
function renderAndroidArtisticPreview(canvas,source,filterId,cssFilter='none'){
 if(!canvas||!source)return;
 const token=Number(canvas.dataset.renderToken||0)+1;canvas.dataset.renderToken=String(token);
 const image=new Image();
 image.onload=()=>{
  if(Number(canvas.dataset.renderToken)!==token)return;
  const scale=Math.min(1,720/Math.max(image.naturalWidth,image.naturalHeight));
  const width=Math.max(1,Math.round(image.naturalWidth*scale)),height=Math.max(1,Math.round(image.naturalHeight*scale));
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
  ctx.drawImage(image,0,0,width,height);
  if(filterId!=='pencil'&&filterId!=='cartoon'){canvas.style.filter=cssFilter;return;}
  const frame=ctx.getImageData(0,0,width,height),input=frame.data,output=new Uint8ClampedArray(input);
  const count=width*height,luma=new Uint8Array(count);
  for(let i=0,p=0;i<count;i++,p+=4)luma[i]=(77*input[p]+150*input[p+1]+29*input[p+2])>>8;
  const lum=(x,y)=>luma[Math.max(0,Math.min(height-1,y))*width+Math.max(0,Math.min(width-1,x))];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const tl=lum(x-1,y-1),tc=lum(x,y-1),tr=lum(x+1,y-1),ml=lum(x-1,y),mr=lum(x+1,y),bl=lum(x-1,y+1),bc=lum(x,y+1),br=lum(x+1,y+1);
   const gx=-tl+tr-2*ml+2*mr-bl+br,gy=-tl-2*tc-tr+bl+2*bc+br,edge=Math.min(255,Math.sqrt(gx*gx+gy*gy)*.9),i=y*width+x,p=i*4;
   if(filterId==='pencil'){const v=Math.max(0,Math.min(255,255-edge-(255-luma[i])/5));output[p]=output[p+1]=output[p+2]=v;}
   else{let r=Math.min(255,Math.round(input[p]/51)*51),g=Math.min(255,Math.round(input[p+1]/51)*51),b=Math.min(255,Math.round(input[p+2]/51)*51);if(edge>92){r*=.28;g*=.28;b*=.28;}output[p]=r;output[p+1]=g;output[p+2]=b;}
  }
  frame.data.set(output);ctx.putImageData(frame,0,0);canvas.style.filter='none';
 };
 image.onerror=()=>{if(Number(canvas.dataset.renderToken)!==token)return;canvas.width=1;canvas.height=1;};
 image.src=source;
}
function showPhotoSessionResult(completedComposition=false){
 const photos=photoSession?.photos?.length?photoSession.photos:[lastPhoto],count=photos.length;
 if(!completedComposition&&photoSession?.photos?.length&&!photoSession.composed&&!photoSession.filterConfirmed){
  const filters=[{id:'original',name:'Original',css:'none'},{id:'sepia',name:'Sepia',css:'sepia(100%)'},{id:'chrome',name:'Chrome / Vivid',css:'saturate(160%) contrast(120%)'},{id:'vintage',name:'Vintage',css:'sepia(40%) saturate(120%) contrast(90%)'},{id:'mono',name:'Hitam Putih',css:'grayscale(100%) contrast(120%)'},{id:'cool',name:'Cool / Cinematic',css:'hue-rotate(15deg) saturate(85%) contrast(105%)'},{id:'wedding-cold-wind',name:'Wedding Cold Wind',css:'saturate(78%) hue-rotate(8deg) brightness(1.05)'},{id:'pencil',name:'Sketsa Pensil',css:'grayscale(100%) contrast(185%) brightness(0.92)'},{id:'cartoon',name:'Kartun / Ilustrasi',css:'saturate(165%) contrast(128%)'}];
  if(!filters.some(f=>f.id===photoSession.filter))photoSession.filter='original';
  if(!Number.isInteger(photoSession.previewIndex)||photoSession.previewIndex<0||photoSession.previewIndex>=photos.length)photoSession.previewIndex=photos.length-1;
  const previewIndex=photoSession.previewIndex;
  const configuredSlots=Array.isArray(settings.layoutSlots)?settings.layoutSlots:[];
  const slotCount=configuredSlots.length||count;
  const sourceIndexes=androidSessionPhotoSources();
  if(!Array.isArray(photoSession.slotSources)||photoSession.slotSources.length!==slotCount){
   photoSession.slotSources=Array.from({length:slotCount},(_,i)=>{
    if(configuredSlots.length){const source=Number.isInteger(Number(configuredSlots[i]?.photo_index))?Number(configuredSlots[i].photo_index):i;const mapped=sourceIndexes.indexOf(source);return mapped>=0?Math.min(mapped,count-1):Math.min(i,count-1);}
    return Math.min(i,count-1);
   });
  }
  const slotPickerHtml=Array.from({length:slotCount},(_,i)=>`<label class="android-slot-choice"><b>Slot ${i+1}</b><select data-android-slot-source="${i}">${photos.map((src,n)=>`<option value="${n}" ${Number(photoSession.slotSources[i])===n?'selected':''}>Gunakan Foto ${n+1}</option>`).join('')}</select></label>`).join('');
  if(!photoSession.textOverlay)photoSession.textOverlay={value:'',font:'sans',color:'#ffffff',size:50,x:.5,y:.88};
  const overlay=photoSession.textOverlay;
  display('output',androidPhotoFlowSteps(4)+panel('Pilih Filter Foto',`<p class="muted">Periksa setiap foto, pilih foto untuk pratinjau, lalu tentukan filter yang akan diterapkan ke seluruh hasil sesi.</p><div class="android-result"><canvas id="androidFilterPreview" role="img" aria-label="Pratinjau foto ${previewIndex+1}" style="width:100%;max-width:100%;max-height:300px;height:auto;object-fit:contain;filter:${filters.find(f=>f.id===photoSession.filter).css}"></canvas></div><div class="android-session-thumbnails" id="androidFilterPhotoPicker">${photos.map((src,i)=>`<button type="button" class="android-filter-photo ${i===previewIndex?'is-selected':''}" data-android-photo-index="${i}" aria-pressed="${i===previewIndex}"><img src="${src}" alt="Pilih foto ${i+1}"><span>Foto ${i+1}</span></button>`).join('')}</div><div class="android-slot-picker"><h4>Pilih Foto untuk Setiap Slot Frame</h4><p class="muted">Pilih foto yang mengisi tiap slot. Foto yang sama boleh digunakan lebih dari sekali.</p><div class="android-slot-choice-grid">${slotPickerHtml}</div></div><section class="android-text-editor"><h4>Teks pada Frame</h4><p class="muted">Teks dirender ke file hasil akhir di atas frame PNG. Kosongkan untuk tanpa teks.</p><label class="android-text-field">Tulisan (maks. 100 karakter)<input id="androidFrameText" type="text" maxlength="100" value="${esc(overlay.value)}" placeholder="Nama atau ucapan…"></label><div class="android-text-controls"><label class="android-text-field">Font<select id="androidFrameFont"><option value="sans" ${overlay.font==='sans'?'selected':''}>Arial / Sans</option><option value="serif" ${overlay.font==='serif'?'selected':''}>Georgia / Serif</option><option value="mono" ${overlay.font==='mono'?'selected':''}>Consolas / Mono</option><option value="script" ${overlay.font==='script'?'selected':''}>Italic</option></select></label><label class="android-text-field">Warna<input id="androidFrameColor" type="color" value="${/^#[0-9a-f]{6}$/i.test(overlay.color)?overlay.color:'#ffffff'}"></label><label class="android-text-field">Ukuran <output id="androidFrameSizeValue">${Number(overlay.size)||50}</output><input id="androidFrameSize" type="range" min="15" max="150" value="${Math.max(15,Math.min(150,Number(overlay.size)||50))}"></label><label class="android-text-field">Posisi<select id="androidFramePosition"><option value="top" ${overlay.y<.5?'selected':''}>Atas</option><option value="center" ${overlay.y>=.5&&overlay.y<.7?'selected':''}>Tengah</option><option value="bottom" ${overlay.y>=.7?'selected':''}>Bawah</option></select></label></div><div class="android-text-canvas" id="androidTextCanvas" aria-label="Area pratinjau posisi tulisan"><div class="android-text-preview" id="androidFrameTextPreview" role="slider" tabindex="0" aria-label="Geser untuk mengatur posisi tulisan" style="left:${overlay.x*100}%;top:${overlay.y*100}%;color:${overlay.color}">${esc(overlay.value)||'Pratinjau teks'}</div></div><p class="android-text-hint">Sentuh dan geser tulisan pada area pratinjau untuk menentukan posisi. Bisa juga gunakan pilihan posisi.</p></section><div class="android-filter-grid">${filters.map(f=>`<button type="button" class="btn ${photoSession.filter===f.id?'':'secondary'}" data-android-filter="${f.id}">${f.name}</button>`).join('')}</div><div class="android-action-row"><button class="btn" id="applyAndroidFilter">Terapkan Filter & Susun Hasil</button><button class="btn secondary" id="skipAndroidFilter">Lanjut tanpa Filter</button></div>`),true,4);const filterPanel=$('#content .panel');filterPanel?.classList.add('filter-review-panel');
  if(filterPanel&&!filterPanel.querySelector('.filter-review-layout')){
   const head=document.createElement('div');head.className='filter-review-head';
   const eyebrow=filterPanel.querySelector(':scope > .eyebrow2'),heading=filterPanel.querySelector(':scope > h3'),intro=filterPanel.querySelector(':scope > p');
   [eyebrow,heading,intro].forEach(node=>{if(node)head.append(node);});
   const layout=document.createElement('div');layout.className='filter-review-layout';
   const previewColumn=document.createElement('div');previewColumn.className='filter-preview-column';
   const pickerColumn=document.createElement('div');pickerColumn.className='filter-picker-column';
   const filterPreview=$('#androidFilterPreview')?.parentElement;
   filterPreview?.classList.add('filter-preview-frame');
   if(filterPreview)previewColumn.append(filterPreview);
   const caption=document.createElement('div');caption.className='filter-preview-caption';caption.textContent='PREVIEW FOTO TERPILIH · PROPORSI ASLI DIPERTAHANKAN';previewColumn.append(caption);
   const photoPicker=$('#androidFilterPhotoPicker');photoPicker?.classList.add('filter-photo-picker');if(photoPicker)previewColumn.append(photoPicker);
   const pickerTitle=document.createElement('div');pickerTitle.className='filter-picker-title';pickerTitle.textContent='PILIH FILTER FOTO';pickerColumn.append(pickerTitle);
   const filterGrid=$('.android-filter-grid');filterGrid?.classList.add('filter-picker-grid');if(filterGrid)pickerColumn.append(filterGrid);
   document.querySelectorAll('[data-android-filter]').forEach(el=>el.classList.add('filter-choice'));
   const slotPicker=filterPanel.querySelector('.android-slot-picker');if(slotPicker)pickerColumn.append(slotPicker);
   const textEditor=filterPanel.querySelector('.android-text-editor');if(textEditor)pickerColumn.append(textEditor);
   const actionRow=filterPanel.querySelector('.android-action-row');if(actionRow)pickerColumn.append(actionRow);
   layout.append(previewColumn,pickerColumn);filterPanel.prepend(head);filterPanel.append(layout);
  }
  renderAndroidArtisticPreview($('#androidFilterPreview'),photos[previewIndex],photoSession.filter,filters.find(f=>f.id===photoSession.filter)?.css||'none');
  document.querySelectorAll('[data-android-photo-index]').forEach(button=>button.onclick=()=>{photoSession.previewIndex=Number(button.dataset.androidPhotoIndex);const img=$('#androidFilterPreview');if(img){img.setAttribute('aria-label','Pratinjau foto '+(photoSession.previewIndex+1));renderAndroidArtisticPreview(img,photos[photoSession.previewIndex],photoSession.filter,filters.find(f=>f.id===photoSession.filter)?.css||'none');}document.querySelectorAll('[data-android-photo-index]').forEach(b=>{const active=b===button;b.classList.toggle('is-selected',active);b.setAttribute('aria-pressed',String(active));});});
  document.querySelectorAll('[data-android-slot-source]').forEach(select=>select.onchange=()=>{photoSession.slotSources[Number(select.dataset.androidSlotSource)]=Number(select.value);});
  document.querySelectorAll('[data-android-filter]').forEach(button=>button.onclick=()=>{photoSession.filter=button.dataset.androidFilter;const f=filters.find(x=>x.id===photoSession.filter);const img=$('#androidFilterPreview');if(img)renderAndroidArtisticPreview(img,photos[photoSession.previewIndex],photoSession.filter);document.querySelectorAll('[data-android-filter]').forEach(b=>b.classList.toggle('secondary',b!==button));});
  const syncTextOverlay=()=>{
   overlay.value=$('#androidFrameText')?.value.slice(0,100)||'';
   overlay.font=$('#androidFrameFont')?.value||'sans';
   overlay.color=$('#androidFrameColor')?.value||'#ffffff';
   overlay.size=Math.max(15,Math.min(150,Number($('#androidFrameSize')?.value)||50));
   const position=$('#androidFramePosition')?.value||'bottom';
   if(!Number.isFinite(overlay.x))overlay.x=.5;
   if(!Number.isFinite(overlay.y))overlay.y=.88;
   if(!overlay.dragged){overlay.x=.5;overlay.y=position==='top'?.14:position==='center'?.52:.88;}
   const preview=$('#androidFrameTextPreview'),canvas=$('#androidTextCanvas');if(preview){preview.textContent=overlay.value||'Pratinjau teks';preview.style.color=overlay.color;preview.style.fontSize=(overlay.size*(canvas?.clientWidth||320)/1000)+'px';preview.style.left=(overlay.x*100)+'%';preview.style.top=(overlay.y*100)+'%';}
   const sizeLabel=$('#androidFrameSizeValue');if(sizeLabel)sizeLabel.textContent=String(overlay.size);
  };
  ['androidFrameText','androidFrameFont','androidFrameColor','androidFrameSize','androidFramePosition'].forEach(id=>{const el=$('#'+id);if(el)el.addEventListener('input',()=>{if(id==='androidFramePosition')overlay.dragged=false;syncTextOverlay();});});
  const textCanvas=$('#androidTextCanvas'),textPreview=$('#androidFrameTextPreview');
  syncTextOverlay();
  if(textCanvas&&textPreview){
   if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(()=>{textPreview.style.fontSize=(overlay.size*textCanvas.clientWidth/1000)+'px';});observer.observe(textCanvas);}
   let dragging=false;
   const moveText=(event)=>{
    if(!dragging)return;
    const rect=textCanvas.getBoundingClientRect();
    overlay.x=Math.max(.05,Math.min(.95,(event.clientX-rect.left)/rect.width));
    const previewY=Math.max(.08,Math.min(.92,(event.clientY-rect.top)/rect.height));
    overlay.y=previewY;overlay.dragged=true;
    textPreview.style.left=(overlay.x*100)+'%';textPreview.style.top=(previewY*100)+'%';
    const pos=$('#androidFramePosition');if(pos)pos.value=previewY<.33?'top':previewY<.68?'center':'bottom';
   };
   textPreview.addEventListener('pointerdown',event=>{dragging=true;textPreview.setPointerCapture(event.pointerId);event.preventDefault();});
   textPreview.addEventListener('pointermove',moveText);
   const endDrag=()=>{dragging=false;};textPreview.addEventListener('pointerup',endDrag);textPreview.addEventListener('pointercancel',endDrag);
   textPreview.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();overlay.x=Math.max(.05,Math.min(.95,overlay.x+(event.key==='ArrowLeft'?-0.02:event.key==='ArrowRight'?0.02:0)));overlay.y=Math.max(.05,Math.min(.95,overlay.y+(event.key==='ArrowUp'?-0.02:event.key==='ArrowDown'?0.02:0)));overlay.dragged=true;textPreview.style.left=(overlay.x*100)+'%';textPreview.style.top=(overlay.y*100)+'%';});
  }
  const apply=()=>{syncTextOverlay();photoSession.filterConfirmed=true;showPhotoSessionResult(false);};
  $('#applyAndroidFilter').onclick=apply;$('#skipAndroidFilter').onclick=()=>{photoSession.filter='original';apply();};
  return;
 }
 if(!completedComposition&&photoSession?.photos?.length&&!photoSession.composed){
  if(photoSession.composing)return;
  photoSession.composing=true;
  display('output',androidPhotoFlowSteps(5)+panel('Menyusun Hasil Sesi',`<div class="notice">Menggabungkan ${count} foto ke dalam layout multi-slot dan menerapkan frame PNG…</div><div class="android-session-thumbnails">${photos.map((src,i)=>`<figure><img src="${src}" alt="Foto sesi ${i+1}"><figcaption>Foto ${i+1}</figcaption></figure>`).join('')}</div><div class="android-note">Jangan tutup aplikasi sampai komposisi selesai.</div>`),true,5);
  native.composeSession(JSON.stringify({slots:androidSessionLayout(),text:photoSession?.textOverlay||{value:''}}),photoSession?.filter||'original');
  return;
 }
 photoSession.composed=completedComposition||photoSession?.composed||false;
 display('output',androidPhotoFlowSteps(5)+panel('Hasil Sesi Foto',`<div class="notice">${count} foto sesi tersimpan di Pictures/KACA-ID. ${photoSession?.composed?'Komposisi multi-slot berhasil dibuat.':'Komposisi belum berhasil; foto individual tetap tersedia.'}</div><div class="android-result"><img src="${lastPhoto}" alt="Hasil komposisi sesi" style="max-width:100%;max-height:420px;object-fit:contain"></div><div class="android-session-thumbnails">${photos.map((src,i)=>`<figure><img src="${src}" alt="Foto sumber ${i+1}"><figcaption>Foto ${i+1}</figcaption></figure>`).join('')}</div><div class="android-action-row"><button class="btn" id="again">Sesi Baru</button>${settings.retakeEnabled===false?'':'<button class="btn secondary" id="retakeLast">Ulangi Foto Terakhir</button>'}${photoSession?.composed?'':'<button class="btn secondary" id="retryCompose">Susun Ulang</button>'}<button class="btn secondary" id="share">Bagikan Hasil Sesi</button><button class="btn secondary" id="home">Dashboard</button><button class="btn secondary" id="androidQuickPrint4R">Cetak 4R</button><button class="btn secondary" id="androidQuickPrint2R">Cetak 2R</button><button class="btn secondary" id="androidQuickPrintStrip">Cetak Strip</button></div>`),true,5);
 const resultPanel=$('#content .panel');
 resultPanel?.classList.add('result-card-final');
 const resultNotice=resultPanel?.querySelector(':scope > .notice');
 const resultEyebrow=resultPanel?.querySelector(':scope > .eyebrow2');
 const resultHeading=resultPanel?.querySelector(':scope > h3');
 const resultPreview=resultPanel?.querySelector(':scope > .android-result');
 const resultThumbs=resultPanel?.querySelector(':scope > .android-session-thumbnails');
 const resultActions=resultPanel?.querySelector(':scope > .android-action-row');
 if(resultPanel&&resultPreview&&resultActions&&!resultPanel.querySelector('.result-workspace-final')){
  // Replace the generic panel heading/notice with the dedicated result workspace header.
  resultNotice?.remove();resultEyebrow?.remove();resultHeading?.remove();
  const topline=document.createElement('div');topline.className='result-topline';
  const toplineTitle=document.createElement('b');toplineTitle.textContent='HASIL SESI KACA.ID';
  const toplineMeta=document.createElement('span');toplineMeta.textContent=count+' foto · '+(photoSession?.composed?'Komposisi selesai':'Foto tersimpan lokal');
  topline.append(toplineTitle,toplineMeta);
  const workspace=document.createElement('div');workspace.className='result-workspace-final';
  const previewColumn=document.createElement('section');previewColumn.className='result-preview-column-final';
  const previewCaption=document.createElement('div');previewCaption.className='result-preview-caption';previewCaption.textContent='PREVIEW HASIL FOTO';
  resultPreview.classList.add('result-preview-stage');previewColumn.append(resultPreview,previewCaption);
  if(resultThumbs){resultThumbs.classList.add('result-source-thumbnails');previewColumn.append(resultThumbs);}
  const filesColumn=document.createElement('section');filesColumn.className='result-files-column-final';
  const localCard=document.createElement('section');localCard.className='drive-qr-card android-local-result-card';
  const localCopy=document.createElement('div');localCopy.className='drive-qr-copy';
  const localTitle=document.createElement('b');localTitle.textContent='HASIL TERSIMPAN DI PERANGKAT';
  const localText=document.createElement('p');localText.textContent='Foto sesi disimpan di Pictures/KACA-ID. Bagikan atau cetak melalui tombol di bawah.';
  const localState=document.createElement('span');localState.className='android-local-result-state';localState.textContent=photoSession?.composed?'Komposisi foto berhasil dibuat.':'Foto individual tersedia; komposisi belum berhasil.';
  localCopy.append(localTitle,localText,localState);localCard.append(localCopy);
  filesColumn.append(localCard);
  resultActions.classList.add('result-preview-controls');filesColumn.append(resultActions);
  workspace.append(previewColumn,filesColumn);
  resultPanel.append(topline,workspace);
 }
 $('#again').onclick=()=>capture();if($('#retakeLast'))$('#retakeLast').onclick=retakeSessionPhoto;if($('#retryCompose'))$('#retryCompose').onclick=()=>{photoSession.composed=false;photoSession.filterConfirmed=true;showPhotoSessionResult();};$('#share').onclick=()=>native.shareLastPhoto();$('#home').onclick=()=>{photoSession=null;dashboard();};
 $('#androidQuickPrint4R').onclick=()=>native.printLastPhoto('4R',settings.printFit);$('#androidQuickPrint2R').onclick=()=>native.printLastPhoto('2R',settings.printFit);$('#androidQuickPrintStrip').onclick=()=>native.printLastPhoto('2R_STRIP',settings.printFit);
}
window.kacaAndroid={notice:toast,statusChanged:()=>badge(),onHostPause:()=>{stopPreview();},onHostResume:()=>{setTimeout(resumeAndroidPreview,180);},onLastPhotoDiscarded:(ok,message)=>{if(!photoSession)return;photoSession.retakePending=false;if(!ok){toast(message||'Retake gagal disiapkan.');return;}photoSession.photos.pop();photoSession.index=photoSession.photos.length;lastPhoto=photoSession.photos[photoSession.photos.length-1]||'';capture(false,true);},onSessionComposed:(base64)=>{lastPhoto='data:image/jpeg;base64,'+base64;if(photoSession){photoSession.composing=false;photoSession.composed=true;}showPhotoSessionResult(true);},onSessionComposeFailed:(message)=>{if(photoSession)photoSession.composing=false;toast('Komposisi gagal: '+message);showPhotoSessionResult(true);},onActivation:(ok,msg)=>{const b=$('#licenseActivate');if(b)b.disabled=false;toast(msg);badge();},onPhotoReady:(base64)=>{capturePending=false;clearTimeout(capturePendingTimer);capturePendingTimer=null;const captureButton=$('#takePhoto');if(captureButton)captureButton.disabled=false;lastPhoto='data:image/jpeg;base64,'+base64;stopPreview();if(photoSession){photoSession.photos.push(lastPhoto);photoSession.index=photoSession.photos.length;}if(photoSession&&photoSession.photos.length<photoSession.target){capture(false,true);return;}showPhotoSessionResult();}};
window.kacaAndroid.onCaptureFailed=(message)=>{capturePending=false;clearTimeout(capturePendingTimer);capturePendingTimer=null;const button=$('#takePhoto');if(button)button.disabled=false;toast(message||'Pemotretan gagal.');};
window.kacaAndroid.onPtpReport=(report)=>{
 try{
  const p=JSON.parse(report);const message=p.message||'Status kamera PTP diterima.';
  const reportBox=document.getElementById('androidCameraReport');
  if(reportBox){const text=document.createElement('p');text.className='notice';text.textContent=message;reportBox.prepend(text);}
  else toast(message);
 }catch(e){toast('Respons PTP gagal ditampilkan: '+e.message);}
};
document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>go(b.dataset.page)));
let drawerBtn=document.createElement('button');drawerBtn.id='androidDrawerToggle';drawerBtn.textContent='☰ Menu';drawerBtn.onclick=()=>document.body.classList.toggle('android-drawer-open');document.body.appendChild(drawerBtn);
$('#kacaRecoverMenu')?.addEventListener('click',dashboard);
$('#fullscreenToggle')?.addEventListener('click',()=>native.toggleFullscreen());
$('#version').textContent='v0.9.93 Android USB/PTP beta';
document.body.classList.add('android-tablet-ui');document.body.classList.remove('kaca-booting');dashboard();
})();


document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stopPreview();else setTimeout(resumeAndroidPreview,180);});
