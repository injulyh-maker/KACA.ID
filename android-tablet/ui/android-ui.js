/* KACA.ID Android bridge: Windows HTML/CSS shell + Android-supported actions.
   CameraX Live Photo is paired on compatible devices; printer/DSLR limits are reported honestly. */
(()=>{'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const native=window.AndroidBooth;
const settingsKey='kaca_android_ui_settings_v1';
let settings={dashboardTitle:'KACA Studio',dashboardAccent:'#d23a2b',dashboardSurface:'#ffffff',dashboardInk:'#171717',enablePhotoMode:true,enableVideoMode:true,countdown:3,photoSlots:4,photoFilter:'none',photoText:'',photoTextColor:'#FFFFFF',photoTextSize:48,framePhotoScale:100,framePhotoX:0,framePhotoY:0,jpegQuality:95,videoDuration:30,cameraFacing:'user',mirrorPreview:false,showGallery:true};
try{settings={...settings,...JSON.parse(localStorage.getItem(settingsKey)||'{}')};}catch{}
let page='dashboard',stream=null,lastPhoto='',framePreview='',drawer=false,galleryTimer=null;
// Phase 2: explicit multi-slot session state. Media bytes stay in memory; native capture persists originals/results.
let activePhotoSession=null;
const photoSessionKey='kaca_android_active_photo_session_v1';
try{const saved=JSON.parse(localStorage.getItem(photoSessionKey)||'null');if(saved&&Array.isArray(saved.slots)&&saved.slots.length>=1&&saved.slots.length<=12)activePhotoSession=saved;}catch{}
function persistPhotoSession(){try{if(activePhotoSession)localStorage.setItem(photoSessionKey,JSON.stringify(activePhotoSession));else localStorage.removeItem(photoSessionKey);}catch(e){console.warn('Sesi belum dapat disimpan lokal',e);}}
function makeSessionThumbnail(dataUrl){return new Promise(resolve=>{const img=new Image();img.onload=()=>{try{const scale=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',0.58));}catch{resolve('');}};img.onerror=()=>resolve('');img.src=dataUrl;});}
settings.jpegQuality=Math.min(100,Math.max(65,Number(settings.jpegQuality)||95));
settings.videoDuration=Math.min(180,Math.max(5,Number(settings.videoDuration)||30));
settings.cameraFacing=['user','environment'].includes(settings.cameraFacing)?settings.cameraFacing:'user';
settings.printPaper=['4R','2R','2R_STRIP'].includes(settings.printPaper)?settings.printPaper:'4R';settings.printFit=settings.printFit==='fill'?'fill':'fit';
const save=()=>localStorage.setItem(settingsKey,JSON.stringify(settings));
const titles={dashboard:'Dashboard',setup:'Setup Wizard',capture:'Capture Studio',videoCapture:'Video Studio',events:'Manajemen Event',sessionSettings:'Pengaturan Sesi',generalSettings:'Pengaturan Umum',frames:'Frame & Layout',filters:'Filter Foto',output:'Output & Cetak',archive:'Arsip Sesi',voucher:'Voucher',payment:'Pembayaran',devices:'Pengaturan Perangkat',printers:'Printer & Kertas',appearance:'Tampilan & Tema',license:'Lisensi KACA.ID',cloudControl:'Cloud Control'};
function status(){try{return JSON.parse(native.status());}catch(e){return {active:false,message:'Android Bridge belum siap'}}}
function badge(){const b=$('.sidebar-bottom');if(!b)return;let s=status();b.innerHTML=`<span class="status-dot"></span> ${s.active?'Lisensi lokal aktif':'Lisensi belum aktif'}<small>${esc(s.boothName||'KACA.ID Android')}</small>`;}
function display(name,html){if(galleryTimer){clearInterval(galleryTimer);galleryTimer=null;}stopPreview();page=name;window.kacaCurrentMenu=name;document.body.classList.toggle('dashboard-mode',name==='dashboard');document.body.classList.remove('photo-session-mode');document.body.classList.toggle('android-capture-mode',name==='capture'||name==='videoCapture');$('#pageTitle').textContent=titles[name]||'KACA.ID';document.querySelectorAll('.nav-item').forEach(e=>e.classList.toggle('active',e.dataset.page===name));$('#content').innerHTML=html;document.body.classList.remove('android-drawer-open');const scroll=document.querySelector('.main');if(scroll)scroll.scrollTop=0;window.scrollTo(0,0);badge();}
function panel(title,body){return `<div class="panel"><div class="eyebrow2">KACA.ID / ANDROID TABLET</div><h3>${title}</h3>${body}</div>`;}
function toast(msg){let el=$('#androidMessage');if(!el){el=document.createElement('div');el.id='androidMessage';el.className='notice';el.style.marginTop='10px';$('#content').prepend(el);}el.textContent=msg;}
function gate(){const s=status();if(s.active)return true;license();toast('Sesi terkunci: lisensi aktif diperlukan untuk sesi foto/video. '+(s.message||''));return false;}
function stopPreview(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}}
async function livePreview(id,placeholder){try{if(!navigator.mediaDevices?.getUserMedia)throw Error('WebView camera API unavailable');stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:settings.cameraFacing}}});const v=document.getElementById(id);if(!v)return stopPreview();v.srcObject=stream;v.style.transform=settings.mirrorPreview?'scaleX(-1)':'none';await v.play();if(placeholder){const p=document.getElementById(placeholder);if(p)p.style.display='none';}}catch(e){if(placeholder){const p=document.getElementById(placeholder);if(p)p.textContent='Preview webcam Android belum tersedia. Kamera tetap dapat digunakan lewat tombol ambil foto.';}}}
function dashboard(){const title=esc(settings.dashboardTitle||'KACA Studio');const galleryImages=Array.isArray(settings.galleryImages)?settings.galleryImages.filter(x=>typeof x==='string'&&x.startsWith('data:image/jpeg;base64,')).slice(0,4):[];display('dashboard',`<div class="studio-dashboard" style="--dash-accent:${esc(settings.dashboardAccent)};--dash-surface:${esc(settings.dashboardSurface)};--dash-ink:${esc(settings.dashboardInk)}"><div class="dash-shade"></div><button class="dash-home" id="adminHome" title="Pengaturan Admin">⌂</button><div class="dash-content"><div class="dash-brand" data-ui-part="brand"><h1>${title}</h1></div><section class="dash-camera-card" data-ui-part="preview"><div class="dash-camera-window"><video id="androidDashVideo" autoplay muted playsinline></video><div class="dash-camera-placeholder" id="dashCameraPlaceholder"><span>◉</span><b>Menunggu kamera</b><small>Memeriksa kamera tablet…</small></div><span class="dash-camera-state">KAMERA ANDROID</span></div><div class="dash-mode-actions" data-ui-part="actions">${settings.enablePhotoMode?'<button class="dash-start" id="startPhotoSession"><span class="dash-mode-icon">📷</span><span>PHOTO</span></button>':''}${settings.enableVideoMode?'<button class="dash-start dash-video-start" id="startVideoSession"><span class="dash-mode-icon">🎥</span><span>VIDEO</span></button>':''}</div></section></div><section class="dash-gallery-section" data-ui-part="gallery" ${settings.showGallery?'':'hidden'}><div class="dash-gallery-track">${galleryImages.length?galleryImages.map((src,i)=>`<img class="android-gallery-card" src="${src}" alt="Foto galeri ${i+1}">`).join(''):'<div class="dash-gallery-empty">Upload foto contoh Anda melalui menu Tampilan & Tema</div>'}</div></section></div>`);if(activePhotoSession){const resume=document.createElement('div');resume.className='notice android-session-recovery';resume.innerHTML='<strong>Ada sesi foto yang belum selesai.</strong> <button class="btn secondary" id="resumeAndroidSession">Lanjutkan Sesi</button> <button class="btn secondary" id="discardAndroidSession">Buang Sesi</button>';$('.studio-dashboard')?.prepend(resume);$('#resumeAndroidSession').onclick=sessionReview;$('#discardAndroidSession').onclick=()=>{activePhotoSession=null;persistPhotoSession();dashboard();};}$('#adminHome').onclick=()=>go('generalSettings');$('#startPhotoSession')?.addEventListener('click',startPhotoSession);$('#startVideoSession')?.addEventListener('click',()=>go('videoCapture'));void livePreview('androidDashVideo','dashCameraPlaceholder');if(galleryImages.length>1){galleryTimer=setInterval(()=>{const area=$('.dash-gallery-section');if(!area)return;const width=area.clientWidth||250;const next=area.scrollLeft+Math.round(width*.75);area.scrollTo({left:next>=area.scrollWidth-area.clientWidth-5?0:next,behavior:'smooth'});},4300);}}
function license(){const s=status();display('license',panel('Aktivasi Akun & Lisensi',`<p class="muted">Gunakan akun Cloud dan satu lisensi untuk satu tablet. Setelah aktif, sesi foto dapat berjalan offline sampai tanggal lisensi berakhir.</p><div class="android-status" id="licenseState">${esc(s.message)}</div><div class="form-grid"><div class="field"><label>Alamat server Cloud (HTTPS)</label><input value="https://kacastudio.id" readonly></div><div class="field"><label>Nama booth</label><input id="licenseBooth" value="${esc(s.boothName||'KACA-TABLET')}"></div><div class="field"><label>Email akun</label><input id="licenseEmail" type="email" autocomplete="email"></div><div class="field"><label>Password akun</label><input id="licensePassword" type="password" autocomplete="current-password"></div><div class="field"><label>Kode lisensi</label><input id="licenseCode" autocomplete="off" placeholder="KACA-XXXXXXXX-XXXXXXXXXX"></div></div><div class="actions wrap"><button class="btn" id="licenseActivate">Aktifkan Lisensi</button><button class="btn secondary" id="licenseVerify">Periksa Lisensi Offline</button><button class="btn secondary" id="licensePackages">Lihat Paket & Harga</button></div>`));$('#licenseActivate').onclick=()=>{const bo=$('#licenseBooth').value.trim(),em=$('#licenseEmail').value.trim(),pw=$('#licensePassword').value,co=$('#licenseCode').value.trim();if(!bo||!em||!pw||!co){toast('Lengkapi semua kolom.');return;}$('#licenseActivate').disabled=true;native.activate(em,pw,co,bo);$('#licensePassword').value='';toast('Memeriksa akun dan lisensi melalui Cloud…');};$('#licenseVerify').onclick=()=>license();$('#licensePackages').onclick=()=>native.openUrl('https://kacastudio.id/paket');}
function cloudControl(){const s=status();display('cloudControl',panel('Cloud Account & Lisensi Multi Booth',`<p class="muted">Sesi dan media foto dapat disinkronkan ke Cloud Gallery jika pemilik booth mengaktifkan penyimpanan Web atau Both. Mode Drive tidak diubah otomatis. Tautan publik hanya tersedia setelah upload berhasil.</p><div class="notice" id="cloudInfo">${esc(s.message)}</div><div class="form-grid"><div class="field"><label>Nama Booth</label><input readonly value="${esc(s.boothName||'—')}"></div><div class="field"><label>Server Cloud</label><input readonly value="https://kacastudio.id"></div></div><div class="actions wrap"><button class="btn" id="cloudActivate">Aktivasi Akun / Lisensi</button><button class="btn secondary" id="cloudSync">Sinkronkan Sekarang</button><button class="btn secondary" id="cloudGalleryLinks">QR & Tautan Hasil Web</button></div>`));$('#cloudActivate').onclick=license;$('#cloudSync').onclick=()=>{if(!gate())return;toast('Mengirim sesi dan media yang menunggu ke Cloud…');native.sync();};$('#cloudGalleryLinks').onclick=()=>native.showGalleryLinks();}
function events(){
 const items=Array.isArray(settings.events)?settings.events:[];
 const active=settings.activeEventId||'';
 const rows=items.map((item,i)=>`<article class="panel android-event-row"><div><h4>${esc(item.name)}</h4><small>${esc(item.date||'Tanggal belum diatur')} · ${esc(item.note||'')}</small><p>${item.id===active?'<strong>Event aktif</strong>':'Event tersimpan'}</p></div><div class="android-action-row"><button class="btn secondary" data-event-select="${esc(item.id)}">${item.id===active?'Aktif':'Pilih Event'}</button><button class="btn secondary" data-event-edit="${esc(item.id)}">Edit</button><button class="btn secondary" data-event-delete="${esc(item.id)}">Hapus</button></div></article>`).join('');
 display('events',panel('Manajemen Event',`<p class="muted">Event disimpan lokal pada tablet. Pilih event aktif agar sesi foto baru memiliki identitas event.</p><div class="android-settings-section"><h4 id="eventFormTitle">Tambah Event</h4><div class="form-grid"><div class="field"><label for="eventName">Nama Event</label><input id="eventName" maxlength="80" placeholder="Contoh: Wisuda 2026"></div><div class="field"><label for="eventDate">Tanggal</label><input id="eventDate" type="date"></div><div class="field"><label for="eventNote">Catatan</label><input id="eventNote" maxlength="120" placeholder="Lokasi / keterangan"></div></div><div class="android-action-row"><button class="btn" id="saveAndroidEvent">Simpan Event</button><button class="btn secondary" id="cancelAndroidEvent" hidden>Batal Edit</button></div></div><div class="android-event-list">${rows||'<div class="android-note">Belum ada event. Buat event pertama di atas.</div>'}</div><div class="android-action-row"><button class="btn secondary" id="clearActiveEvent">Lepas Event Aktif</button></div>`));
 let editing='';
 const reset=()=>{editing='';$('#eventName').value='';$('#eventDate').value='';$('#eventNote').value='';$('#eventFormTitle').textContent='Tambah Event';$('#cancelAndroidEvent').hidden=true;};
 $('#saveAndroidEvent').onclick=()=>{const name=$('#eventName').value.trim();if(!name){toast('Nama event wajib diisi.');return;}const data={id:editing||('evt-'+Date.now()),name,date:$('#eventDate').value,note:$('#eventNote').value.trim(),updatedAt:new Date().toISOString()};const list=Array.isArray(settings.events)?settings.events:[];const idx=list.findIndex(x=>x.id===data.id);if(idx>=0)list[idx]=data;else list.push(data);settings.events=list;save();events();toast('Event tersimpan pada tablet.');};
 $('#cancelAndroidEvent').onclick=reset;
 document.querySelectorAll('[data-event-select]').forEach(b=>b.onclick=()=>{settings.activeEventId=b.dataset.eventSelect;save();events();});
 document.querySelectorAll('[data-event-edit]').forEach(b=>b.onclick=()=>{const item=items.find(x=>x.id===b.dataset.eventEdit);if(!item)return;editing=item.id;$('#eventName').value=item.name;$('#eventDate').value=item.date||'';$('#eventNote').value=item.note||'';$('#eventFormTitle').textContent='Edit Event';$('#cancelAndroidEvent').hidden=false;$('#eventName').focus();});
 document.querySelectorAll('[data-event-delete]').forEach(b=>b.onclick=()=>{const id=b.dataset.eventDelete;settings.events=items.filter(x=>x.id!==id);if(settings.activeEventId===id)settings.activeEventId='';save();events();});
 $('#clearActiveEvent').onclick=()=>{settings.activeEventId='';save();events();};
}
function startPhotoSession(){
 if(!gate())return;
 const count=Math.max(1,Math.min(12,Number(settings.photoSlots)||4));
 activePhotoSession={id:'android-'+Date.now(),eventId:settings.activeEventId||'',eventName:(settings.events||[]).find(x=>x.id===settings.activeEventId)?.name||'',startedAt:new Date().toISOString(),slots:Array.from({length:count},(_,i)=>({index:i,status:'empty',photo:'',zoom:100,offsetX:0,offsetY:0})),currentSlot:0};
 if(activePhotoSession.eventId)native.activateEventFrame(activePhotoSession.eventId);
 capture();
}
function sessionReview(){
 if(!activePhotoSession){dashboard();return;}
 stopPreview();
 persistPhotoSession();
 const done=activePhotoSession.slots.filter(x=>x.status==='done').length;
 const cards=activePhotoSession.slots.map(slot=>`<article class="panel android-session-slot"><h4>Slot ${slot.index+1}</h4>${slot.photo?`<img class="android-session-thumb" src="${slot.photo}" alt="Foto slot ${slot.index+1}">`:'<div class="android-session-empty">Belum diisi</div>'}${slot.status==='done'?`<div class="android-note">${slot.livePhotoAvailable===true?'Live Photo MP4 tersimpan':slot.livePhotoAvailable===false?'Foto saja — Live Photo tidak didukung':'Status Live Photo belum diketahui'}</div>`:''}<div class="android-slot-edit"><label>Zoom <input type="range" min="100" max="180" step="5" value="${slot.zoom||100}" data-slot-zoom="${slot.index}"><output>${slot.zoom||100}%</output></label><label>Geser horizontal <input type="range" min="-50" max="50" step="5" value="${slot.offsetX||0}" data-slot-x="${slot.index}"><output>${slot.offsetX||0}</output></label><label>Geser vertikal <input type="range" min="-50" max="50" step="5" value="${slot.offsetY||0}" data-slot-y="${slot.index}"><output>${slot.offsetY||0}</output></label></div><div class="android-action-row"><button class="btn secondary" data-retake-slot="${slot.index}">${slot.status==='done'?'Ambil Ulang':'Ambil Foto'}</button></div></article>`).join('');
 display('capture',panel('Review Sesi Foto',`<p class="muted">Pilih slot mana pun untuk mengambil atau mengulang foto. Sesi ${done}/${activePhotoSession.slots.length} slot terisi.</p><div class="android-session-grid">${cards}</div><div class="android-action-row"><label class="field">Layout Kolase<select id="androidCompositeLayout"><option value="grid2">Grid 2 kolom</option><option value="grid3">Grid 3 kolom</option><option value="stripV">Strip vertikal</option><option value="stripH">Strip horizontal</option></select></label><label class="field">Rasio Kanvas<select id="androidCanvasRatio"><option value="3:4">3:4 — Potret</option><option value="4:3">4:3 — Lanskap</option><option value="1:1">1:1 — Persegi</option><option value="9:16">9:16 — Story</option></select></label><label class="field">Jarak Antar Foto<select id="androidCanvasGap"><option value="0">Tanpa jarak</option><option value="12">Tipis</option><option value="24" selected>Normal</option><option value="48">Lebar</option></select></label><label class="field">Warna Latar<select id="androidCanvasBackground"><option value="#FFFFFF">Putih</option><option value="#000000">Hitam</option><option value="#F2F2F2">Abu-abu muda</option><option value="#DCEBFF">Biru muda</option></select></label><button class="btn" id="composeAndroidSession" ${done<2?"disabled":""}>Buat Kolase ${done} Foto</button><button class="btn secondary" id="finishAndroidSession" ${done===0?"disabled":""}>Selesaikan tanpa Kolase</button><button class="btn secondary" id="cancelAndroidSession">Batalkan Sesi</button></div>`));
 document.querySelectorAll('[data-slot-zoom]').forEach(el=>el.addEventListener('input',()=>{const slot=activePhotoSession.slots[Number(el.dataset.slotZoom)];slot.zoom=Number(el.value);el.nextElementSibling.value=el.value+'%';persistPhotoSession();}));
 document.querySelectorAll('[data-slot-x]').forEach(el=>el.addEventListener('input',()=>{const slot=activePhotoSession.slots[Number(el.dataset.slotX)];slot.offsetX=Number(el.value);el.nextElementSibling.value=el.value;persistPhotoSession();}));
 document.querySelectorAll('[data-slot-y]').forEach(el=>el.addEventListener('input',()=>{const slot=activePhotoSession.slots[Number(el.dataset.slotY)];slot.offsetY=Number(el.value);el.nextElementSibling.value=el.value;persistPhotoSession();}));
 document.querySelectorAll('[data-retake-slot]').forEach(btn=>btn.addEventListener('click',()=>{activePhotoSession.currentSlot=Number(btn.dataset.retakeSlot);capture();}));
 $('#composeAndroidSession').onclick=()=>{const slots=activePhotoSession.slots.filter(x=>x.status==='done'&&x.mediaUri).map(x=>({uri:x.mediaUri,originalUri:x.originalUri||'',zoom:x.zoom||100,offsetX:x.offsetX||0,offsetY:x.offsetY||0}));if(slots.length<2){toast('Minimal dua foto slot harus tersedia.');return;}native.composeSession(JSON.stringify({slots,layout:$('#androidCompositeLayout').value,canvasRatio:$('#androidCanvasRatio').value,gap:Number($('#androidCanvasGap').value),backgroundColor:$('#androidCanvasBackground').value,eventName:activePhotoSession.eventName||''}));};
 $('#finishAndroidSession').onclick=()=>{activePhotoSession.completedAt=new Date().toISOString();const summary=activePhotoSession;activePhotoSession=null;persistPhotoSession();display('archive',panel('Sesi Foto Selesai',`<div class="notice">Sesi ${esc(summary.id)} selesai. ${summary.slots.filter(x=>x.status==='done').length} slot foto berhasil diisi. Foto asli dan hasil yang diambil tersimpan melalui Android MediaStore.</div><div class="android-session-grid">${summary.slots.map(x=>x.photo?`<img class="android-session-thumb" src="${x.photo}" alt="Slot ${x.index+1}">`:'').join('')}</div><div class="android-action-row"><button class="btn" id="newAndroidSession">Sesi Baru</button><button class="btn secondary" id="homeAndroidSession">Dashboard</button></div>`));$('#newAndroidSession').onclick=startPhotoSession;$('#homeAndroidSession').onclick=dashboard;};
 $('#cancelAndroidSession').onclick=()=>{activePhotoSession=null;persistPhotoSession();dashboard();};
}
function capture(video=false){if(!gate())return;display(video?'videoCapture':'capture',`<div class="capture-grid"><div class="panel"><div class="eyebrow2">KACA.ID / ${video?'VIDEO':'CAPTURE'} STUDIO</div><h3>${video?'Sesi Video':'Sesi Pemotretan'}</h3><div class="capture-preview" id="capturePreview"><video id="androidCaptureVideo" autoplay muted playsinline></video><div class="count-overlay" id="countOverlay" hidden></div><button class="preview-start-button" id="flowStart">${video?'MULAI VIDEO':'MULAI SESI'}</button><div class="preview-bottom-controls"><button type="button" class="preview-tool-button" id="takePhoto">${video?'REKAM VIDEO':'AMBIL FOTO'}</button></div></div><div class="capture-settings"><div class="field"><label>Countdown Capture</label><select id="shotCountdown">${[0,3,5,10].map(n=>`<option value="${n}" ${Number(settings.countdown)===n?'selected':''}>${n===0?'Tanpa countdown':n+' detik'}</option>`).join('')}</select></div></div><div class="android-note">${video?'Mode VIDEO merekam klip terpisah melalui kamera Android. Mode PHOTO memakai CameraX untuk mengambil foto dan klip Live Photo MP4 secara berpasangan pada kamera yang kompatibel.':'Mode PHOTO memakai CameraX untuk foto dan Live Photo MP4. DSLR/PTP tetap memakai jalur foto tersendiri; perangkat yang tidak mendukung video bersamaan tetap mengambil foto biasa.'}</div><div id="captureStatus" class="notice">Siap mengambil foto dari kamera Android.</div></div></div>);if(!video){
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
let busy=false;const start=async()=>{if(busy)return;busy=true;const n=Number($('#shotCountdown').value)||0;settings.countdown=n;save();const action=()=>{if(video)native.recordVideo(settings.activeEventId?(settings.events||[]).find(x=>x.id===settings.activeEventId)?.name||'':'');else{const src=document.getElementById('ptpCameraSelect')?.value||'tablet';if(src.startsWith('usb:')){const status=document.getElementById('captureStatus');if(status)status.textContent='Memotret DSLR USB/PTP dan mengunduh JPEG...';native.captureUsbPtp(Number(src.slice(4)),activePhotoSession?.eventName||'');}else{stopPreview();native.capture(activePhotoSession?.eventName||'');}}};for(let i=n;i>0;i--){const overlay=$('#countOverlay');if(!overlay)break;overlay.hidden=false;overlay.textContent=i;androidPlayAudio('countdown',i);await new Promise(res=>setTimeout(res,1000));}if($('#countOverlay'))$('#countOverlay').hidden=true;if(!video)androidPlayAudio('shutter',0);action();busy=false;};$('#flowStart').onclick=start;$('#takePhoto').onclick=start;decorateCaptureSession(video);}
}
function decorateCaptureSession(video){
 if(video||!activePhotoSession)return;
 const session=activePhotoSession;
 const done=session.slots.filter(x=>x.status==='done').length;
 const tray=session.slots.map(slot=>'<button type="button" class="android-shot-thumb '+(slot.status==='done'?'is-done ':'')+(slot.index===session.currentSlot?'is-current':'')+'" data-shot-slot="'+slot.index+'">'+(slot.photo?'<img src="'+slot.photo+'" alt="Foto slot '+(slot.index+1)+'">':'<span>'+(slot.index+1)+'</span>')+'<small>'+(slot.status==='done'?'✓':'Slot '+(slot.index+1))+'</small></button>').join('');
 const gallery=document.createElement('section');gallery.className='panel android-capture-gallery';
 gallery.innerHTML='<div class="session-photos-heading"><div><div class="eyebrow2">SESSION PHOTOS</div><h3>Foto dalam Sesi</h3></div><strong>'+done+'/'+session.slots.length+'</strong></div><div class="android-shot-progress"><span style="width:'+(done/session.slots.length*100)+'%"></span></div><div class="android-shot-gallery">'+tray+'</div><p class="muted">Foto dan klip Live Photo MP4 direkam bersamaan dalam satu aksi shutter.</p><div class="android-action-row"><button class="btn secondary" id="androidFinishCapture" '+(done===0?'disabled':'')+'>Akhiri & Pilih Foto</button><button class="btn secondary" id="androidCancelCapture">Batalkan Sesi</button></div>';
 document.querySelector('.capture-grid')?.appendChild(gallery);
 gallery.querySelectorAll('[data-shot-slot]').forEach(btn=>btn.onclick=()=>{activePhotoSession.currentSlot=Number(btn.dataset.shotSlot);capture();});
 gallery.querySelector('#androidFinishCapture').onclick=()=>sessionReview();
 gallery.querySelector('#androidCancelCapture').onclick=()=>{stopPreview();activePhotoSession=null;persistPhotoSession();dashboard();};
}
function frames(){
 display('frames',panel('Frame PNG & Penempatan Foto',`<p class="muted">Atur posisi dan ukuran foto di bawah frame PNG. Pengaturan ini tidak mengubah file frame asli dan diterapkan saat hasil foto diproses.</p>
<div class="form-grid"><div class="field"><label>Nama frame</label><input id="frameName" maxlength="60" placeholder="Contoh: Frame Ulang Tahun"></div><div class="field"><label>Impor frame PNG transparan</label><input id="frameFile" type="file" accept="image/png"><small>PNG maksimal 6 MB. Setiap frame disimpan terpisah di tablet; frame yang dipilih digunakan pada pemotretan berikutnya.</small></div></div>
<div class="android-settings-section"><h4>Pustaka Frame Lokal</h4><div id="frameLibraryList" class="android-frame-library"><p class="muted">Memuat frame...</p></div></div>
<div class="android-settings-section"><h4>Frame Khusus Event</h4><p class="muted">Tentukan frame yang otomatis digunakan ketika event dipilih. Event tanpa pengaturan khusus akan memakai frame default.</p><div id="eventFrameAssignments" class="android-frame-library"></div></div>
<div class="android-settings-section"><h4>Penempatan Foto di Dalam Frame</h4>
<div class="field"><label for="framePhotoScale">Ukuran foto / Zoom: <output id="frameScaleValue">${Number(settings.framePhotoScale)||100}%</output></label><input id="framePhotoScale" type="range" min="50" max="200" step="1" value="${Number(settings.framePhotoScale)||100}"><small>100% ukuran normal; lebih besar untuk memperbesar/crop foto, lebih kecil untuk memperkecil.</small></div>
<div class="field"><label for="framePhotoX">Posisi horizontal: <output id="frameXValue">${Number(settings.framePhotoX)||0}</output></label><input id="framePhotoX" type="range" min="-50" max="50" step="1" value="${Number(settings.framePhotoX)||0}"><small>Geser foto ke kiri atau kanan relatif terhadap frame.</small></div>
<div class="field"><label for="framePhotoY">Posisi vertikal: <output id="frameYValue">${Number(settings.framePhotoY)||0}</output></label><input id="framePhotoY" type="range" min="-50" max="50" step="1" value="${Number(settings.framePhotoY)||0}"><small>Geser foto ke atas atau bawah relatif terhadap frame.</small></div>
<div class="android-action-row"><button class="btn secondary" id="resetFramePlacement">Reset Posisi & Ukuran</button><button class="btn" id="saveFramePlacement">Simpan Penempatan Foto</button></div></div>
<img class="android-frames-preview" id="framePreview" alt="Preview frame" ${framePreview?`src="${framePreview}"`:'hidden'}><div id="frameStatus" class="notice">Frame dan penempatan foto disimpan secara lokal pada tablet.</div>`));
 const scale=$('#framePhotoScale'),x=$('#framePhotoX'),y=$('#framePhotoY');
 const updateLabels=()=>{$('#frameScaleValue').value=scale.value+'%';$('#frameXValue').value=x.value;$('#frameYValue').value=y.value;};
 [scale,x,y].forEach(el=>el.addEventListener('input',updateLabels));
 $('#saveFramePlacement').onclick=()=>{settings.framePhotoScale=Math.max(50,Math.min(200,Number(scale.value)||100));settings.framePhotoX=Math.max(-50,Math.min(50,Number(x.value)||0));settings.framePhotoY=Math.max(-50,Math.min(50,Number(y.value)||0));save();saveNativeOptions();$('#frameStatus').textContent='Penempatan foto tersimpan. Pengaturan akan diterapkan pada sesi foto berikutnya.';};
 $('#resetFramePlacement').onclick=()=>{scale.value=100;x.value=0;y.value=0;updateLabels();settings.framePhotoScale=100;settings.framePhotoX=0;settings.framePhotoY=0;save();saveNativeOptions();$('#frameStatus').textContent='Penempatan foto dikembalikan ke posisi normal.';};
 const refreshFrameLibrary=()=>{try{const data=JSON.parse(native.listFrames());const list=$('#frameLibraryList');if(!list)return;const frames=Array.isArray(data.frames)?data.frames:[];list.innerHTML=frames.length?frames.map(item=>'<div class="android-frame-library-item"><span><b>'+esc(item.name)+'</b>'+(item.active?' <small>• AKTIF</small>':'')+'</span><span class="android-frame-library-actions">'+(!item.active?'<button class="btn secondary" data-frame-select="'+esc(item.id)+'">Gunakan</button>':'')+'<button class="btn secondary" data-frame-delete="'+esc(item.id)+'">Hapus</button></span></div>').join(''):'<p class="muted">Belum ada frame. Impor PNG untuk membuat pustaka frame.</p>';list.querySelectorAll('[data-frame-select]').forEach(btn=>btn.onclick=()=>native.selectFrame(btn.dataset.frameSelect));list.querySelectorAll('[data-frame-delete]').forEach(btn=>btn.onclick=()=>{if(confirm('Hapus frame ini dari tablet?'))native.deleteFrame(btn.dataset.frameDelete);});}catch(e){const list=$('#frameLibraryList');if(list)list.textContent='Pustaka frame tidak dapat dibaca: '+e.message;}};
refreshFrameLibrary();
const refreshEventFrameAssignments=()=>{const host=$('#eventFrameAssignments');if(!host)return;const events=Array.isArray(settings.events)?settings.events:[];const frames=(()=>{try{return JSON.parse(native.listFrames()).frames||[];}catch(e){return [];}})();if(!events.length){host.innerHTML='<p class="muted">Buat event terlebih dahulu pada menu Manajemen Event.</p>';return;}if(!frames.length){host.innerHTML='<p class="muted">Impor minimal satu frame PNG terlebih dahulu.</p>';return;}host.innerHTML=events.map(ev=>{const selected=native.eventFrameId(ev.id)||'';return '<div class="android-frame-library-item"><span><b>'+esc(ev.name)+'</b><small>Frame event</small></span><select data-event-frame="'+esc(ev.id)+'"><option value="">Gunakan frame default</option>'+frames.map(frame=>'<option value="'+esc(frame.id)+'" '+(frame.id===selected?'selected':'')+'>'+esc(frame.name)+'</option>').join('')+'</select></div>';}).join('');host.querySelectorAll('[data-event-frame]').forEach(select=>select.onchange=()=>native.assignEventFrame(select.dataset.eventFrame,select.value));};
refreshEventFrameAssignments();
$('#frameFile').onchange=()=>{const file=$('#frameFile').files?.[0];if(!file)return;if(file.type!=='image/png'||file.size>6*1024*1024){toast('Pilih PNG maksimal 6 MB.');return;}const r=new FileReader();r.onload=()=>{framePreview=String(r.result);$('#framePreview').src=framePreview;$('#framePreview').hidden=false;$('#frameStatus').textContent='Menyimpan frame ke pustaka tablet...';native.saveFrame(framePreview,$('#frameName').value.trim());};r.readAsDataURL(file);};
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
 display('sessionSettings',panel('Pengaturan Sesi',`<p class="muted">Atur alur booth Android. Live Photo MP4 menggunakan CameraX pada kamera yang kompatibel; perangkat yang tidak mendukung video bersamaan tetap dapat mengambil foto biasa. Cetak otomatis Windows belum tersedia.</p><div class="android-settings-section"><h4>Mode yang Ditampilkan</h4><div class="form-grid"><div class="field"><label><input id="enablePhoto" type="checkbox" ${settings.enablePhotoMode?'checked':''}> Aktifkan PHOTO</label></div><div class="field"><label><input id="enableVideo" type="checkbox" ${settings.enableVideoMode?'checked':''}> Aktifkan VIDEO</label></div></div></div><div class="android-settings-section"><h4>Countdown & Hasil</h4><div class="form-grid"><div class="field"><label for="photoSlots">Jumlah Slot Foto per Sesi</label><select id="photoSlots">${[2,3,4,6,8,9,12].map(n=>`<option value="${n}" ${Number(settings.photoSlots||4)===n?'selected':''}>${n} slot</option>`).join('')}</select></div><div class="field"><label for="defaultCountdown">Countdown Foto / Video</label><select id="defaultCountdown">${[0,3,5,10].map(n=>`<option value="${n}" ${Number(settings.countdown)===n?'selected':''}>${n===0?'Tanpa countdown':n+' detik'}</option>`).join('')}</select></div>${qualityFields()}</div></div><div class="android-action-row"><button class="btn" id="saveSession">Simpan Pengaturan Sesi</button><button class="btn secondary" id="goGeneral">Pengaturan Umum</button></div>`));
 $('#saveSession').onclick=()=>{settings.enablePhotoMode=$('#enablePhoto').checked;settings.enableVideoMode=$('#enableVideo').checked;settings.photoSlots=Math.max(2,Math.min(12,Number($('#photoSlots').value)||4));saveCaptureOptions();};$('#goGeneral').onclick=generalSettings;
}
function archive(){const s=status();const n=Number(s.pending||0);display('archive',panel('Arsip Sesi',`<p class="muted">Hasil foto asli dan hasil dalam frame disimpan di <b>Pictures/KACA-ID</b> pada tablet. Sesi yang belum disinkronkan: <b>${n}</b>.</p><div class="android-action-row"><button class="btn secondary" id="openGallery">Buka Galeri</button><button class="btn" id="syncSessions">Sinkronkan Cloud</button>${lastPhoto?'<button class="btn secondary" id="sharePhoto">Bagikan Foto</button>':''}</div>${lastPhoto?`<img style="max-height:350px;max-width:100%;object-fit:contain" src="${lastPhoto}" alt="Hasil terakhir">`:''}`));$('#openGallery').onclick=()=>native.openGallery();$('#syncSessions').onclick=()=>native.sync();$('#sharePhoto')?.addEventListener('click',()=>native.shareLastPhoto());}
function filters(){
 const choices=[['none','Natural','Warna asli tanpa efek'],['mono','Hitam Putih','Monokrom klasik'],['sepia','Sepia','Nuansa foto hangat vintage'],['warm','Warm','Warna lebih hangat'],['cool','Cool','Warna lebih sejuk'],['vivid','Vivid','Warna dan saturasi lebih kuat']];
 display('filters',panel('Filter Foto Android',`<p class="muted">Pilih filter yang diterapkan saat hasil foto diproses. Foto asli dari kamera tetap disimpan terpisah; filter diterapkan pada hasil JPG.</p><div class="android-filter-grid">${choices.map(([id,name,desc])=>`<label class="android-filter-option"><input type="radio" name="photoFilter" value="${id}" ${(settings.photoFilter||'none')===id?'checked':''}><span><b>${name}</b><small>${desc}</small></span></label>`).join('')}</div><div class="android-action-row"><button class="btn" id="saveAndroidFilter">Simpan Filter</button><button class="btn secondary" id="resetAndroidFilter">Kembalikan Natural</button></div><div class="android-note">Filter ini diproses secara native di Android. Filter live saat preview dan filter OpenCV Windows belum termasuk fitur ini.</div>`));
 $('#saveAndroidFilter').onclick=()=>{settings.photoFilter=document.querySelector('input[name="photoFilter"]:checked')?.value||'none';save();saveNativeOptions();toast('Filter foto disimpan dan akan digunakan pada pemotretan berikutnya.');};
 $('#resetAndroidFilter').onclick=()=>{settings.photoFilter='none';save();saveNativeOptions();filters();toast('Filter dikembalikan ke warna asli.');};
}
function textEditor(){
 display('textEditor',panel('Editor Teks Foto',`<p class="muted">Tambahkan tulisan pada hasil JPG setelah frame diterapkan. Kosongkan tulisan jika tidak ingin mencetak teks. Foto asli kamera tetap disimpan tanpa teks.</p><div class="field"><label for="photoText">Tulisan pada foto</label><textarea id="photoText" maxlength="100" rows="3" placeholder="Masukkan kata atau nama event...">${esc(settings.photoText||'')}</textarea><small>Maksimal 100 karakter. Gunakan baris baru untuk membuat maksimal tiga baris.</small></div><div class="form-grid"><div class="field"><label for="photoTextColor">Warna tulisan</label><input id="photoTextColor" type="color" value="${esc(settings.photoTextColor||'#FFFFFF')}"></div><div class="field"><label for="photoTextSize">Ukuran tulisan</label><select id="photoTextSize">${[24,36,48,60,72,84,96].map(n=>`<option value="${n}" ${Number(settings.photoTextSize||48)===n?'selected':''}>${n}</option>`).join('')}</select></div></div><div class="android-action-row"><button class="btn" id="saveAndroidText">Simpan Teks</button><button class="btn secondary" id="clearAndroidText">Hapus Teks</button></div><div class="android-note">Tulisan dirender secara native pada hasil JPG. Posisi saat ini di bagian bawah-tengah foto; pengaturan font khusus dan posisi bebas masih dalam pengembangan.</div>`));
 $('#saveAndroidText').onclick=()=>{settings.photoText=$('#photoText').value.slice(0,100);settings.photoTextColor=$('#photoTextColor').value;settings.photoTextSize=Math.max(24,Math.min(96,Number($('#photoTextSize').value)||48));save();saveNativeOptions();toast(settings.photoText?'Teks disimpan untuk foto berikutnya.':'Kolom teks kosong; hasil foto tidak akan diberi teks.');};
 $('#clearAndroidText').onclick=()=>{settings.photoText='';$('#photoText').value='';save();saveNativeOptions();toast('Teks dihapus. Hasil foto berikutnya tanpa tulisan.');};
}
function saveNativeOptions(){
 if(typeof native.configure==='function')native.configure(JSON.stringify({jpegQuality:settings.jpegQuality,videoDuration:settings.videoDuration,photoFilter:settings.photoFilter||'none',photoText:settings.photoText||'',photoTextColor:settings.photoTextColor||'#FFFFFF',photoTextSize:Number(settings.photoTextSize)||48,framePhotoScale:Number(settings.framePhotoScale)||100,framePhotoX:Number(settings.framePhotoX)||0,framePhotoY:Number(settings.framePhotoY)||0,cameraFacing:settings.cameraFacing||"user",mirrorPreview:!!settings.mirrorPreview}));
}
function qualityFields(){
 return `<div class="field"><label for="jpegQuality">Kualitas JPEG hasil foto</label><select id="jpegQuality">${[70,80,90,95,100].map(n=>`<option value="${n}" ${Number(settings.jpegQuality)===n?'selected':''}>${n}%${n===95?' (disarankan)':''}</option>`).join('')}</select><small>Mengatur kompresi hasil foto Android, bukan resolusi DSLR.</small></div><div class="field"><label for="videoDuration">Durasi maksimal video</label><select id="videoDuration">${[15,30,60,120,180].map(n=>`<option value="${n}" ${Number(settings.videoDuration)===n?'selected':''}>${n} detik</option>`).join('')}</select><small>Kamera bawaan Android dapat menerapkan batasnya sendiri.</small></div>`;
}
function cameraFields(){
 return `<div class="field"><label for="cameraFacing">Kamera preview</label><select id="cameraFacing"><option value="user" ${settings.cameraFacing==='user'?'selected':''}>Depan</option><option value="environment" ${settings.cameraFacing==='environment'?'selected':''}>Belakang</option></select><small>Pilihan ini mengatur kamera native untuk foto dan Live Photo.</small></div><div class="field"><label><input type="checkbox" id="mirrorPreview" ${settings.mirrorPreview?'checked':''}> Mirror preview</label><small>Hasil JPEG tidak ikut dibalik.</small></div>`;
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
 display('output',panel('Hasil Foto & Cetak',`<p class="muted">Foto disimpan melalui galeri Android. Kualitas JPEG diterapkan mulai sesi berikutnya.</p><div class="form-grid">${qualityFields()}</div><div class="android-action-row"><button class="btn" id="saveOutput">Simpan Kualitas</button><button class="btn secondary" id="openResults">Buka Arsip</button></div><div class="android-note">Live Photo MP4 tersimpan bersama sesi pada perangkat yang kompatibel. Format WEBM dan QR Google Drive dalam frame belum tersedia; pencetakan menggunakan dialog Android.</div>`));
 $('#saveOutput').onclick=saveCaptureOptions;$('#openResults').onclick=archive;enhanceNativeOutput();
}
function setup(){
 const st=status();
 display('setup',panel('Setup Wizard Android',`<p class="muted">Konfigurasi perangkat sebelum memulai sesi booth.</p><div class="android-setup-list"><div><b>1. Lisensi</b><small>${esc(st.message||'Belum diperiksa')}</small><button class="btn secondary" id="setupLicense">Aktivasi</button></div><div><b>2. Frame PNG</b><small>Unggah frame transparan milik pelanggan.</small><button class="btn secondary" id="setupFrame">Frame & Layout</button></div><div><b>3. Kamera & Kualitas</b><small>Preview depan/belakang, mirror, kualitas hasil.</small><button class="btn secondary" id="setupCamera">Pengaturan Umum</button></div><div><b>4. Mode Sesi</b><small>PHOTO, VIDEO, countdown, dan durasi.</small><button class="btn secondary" id="setupSession">Pengaturan Sesi</button></div></div>`));
 $('#setupLicense').onclick=license;$('#setupFrame').onclick=frames;$('#setupCamera').onclick=generalSettings;$('#setupSession').onclick=sessionSettings;
}
function generic(name){const descriptions={events:'Pengaturan event Windows memerlukan penyimpanan event yang terpisah; porting lengkap masih berjalan.',filters:'Filter live OpenCV Windows belum dibawa ke Android; foto Android tersimpan tanpa filter desktop.',output:'File hasil disimpan di galeri tablet. Fitur printer Windows belum didukung.',printers:'Printer driver Windows dan Canon EDSDK tidak dapat dijalankan sebagai driver Android.',devices:'Kamera tablet dapat dipakai. Kamera DSLR membutuhkan SDK Android dari vendor perangkat.',voucher:'Voucher Cloud dan diskon perangkat belum selesai dipindahkan ke Android.',payment:'Konfigurasi QRIS belum terintegrasi ke Android beta.',generalSettings:'Pengaturan kamera dan kualitas desktop menggunakan backend Python; port Android sedang dikembangkan.',setup:'Upload frame, aktifkan lisensi, lalu mulai PHOTO melalui menu Capture Studio.'};display(name,panel(esc(titles[name]||name),`<div class="android-note">${esc(descriptions[name]||'Fitur Android ini masih dalam pengembangan.')} Tidak ada fitur simulasi yang dianggap sebagai proses berhasil.</div><div class="android-action-row"><button class="btn" id="goFrames">Frame & Layout</button><button class="btn secondary" id="goLicense">Lisensi</button></div>`));$('#goFrames').onclick=frames;$('#goLicense').onclick=license;}
function go(p){switch(p){case 'printers':return androidPrinters();case 'dashboard':return dashboard();case 'license':return license();case 'cloudControl':return cloudControl();case 'capture':return capture();case 'videoCapture':return capture(true);case 'events':return events();case 'filters':return filters();case 'textEditor':return textEditor();case 'frames':return frames();case 'appearance':return appearance();case 'sessionSettings':return sessionSettings();case 'generalSettings':return generalSettings();case 'devices':return devices();case 'setup':return setup();case 'output':return outputSettings();case 'archive':return archive();default:return generic(p);}}
window.kacaAndroid={notice:toast,statusChanged:()=>badge(),frameLibraryChanged:()=>{if(page==='frames')frames();},onActivation:(ok,msg)=>{const b=$('#licenseActivate');if(b)b.disabled=false;const state=$('#licenseState');if(state){state.textContent=msg;state.classList.toggle('android-status-error',!ok);state.classList.toggle('android-status-success',!!ok);}toast(msg);badge();if(ok){const s=status();if(state)state.textContent=s.message||msg;}},onPhotoReady:async(base64,originalUri,mediaUri,livePhotoAvailable)=>{lastPhoto='data:image/jpeg;base64,'+base64;stopPreview();if(activePhotoSession){const slot=activePhotoSession.slots[activePhotoSession.currentSlot];if(slot){slot.photo=await makeSessionThumbnail(lastPhoto);slot.originalUri=originalUri||'';slot.mediaUri=mediaUri||'';slot.livePhotoAvailable=!!livePhotoAvailable;slot.status='done';const next=activePhotoSession.slots.find(x=>x.status!=='done');if(next){activePhotoSession.currentSlot=next.index;persistPhotoSession();capture();}else{persistPhotoSession();sessionReview();}return;}display('output',panel('Hasil Sesi Foto',`<div class="android-result"><div><h3>Foto dalam Frame</h3><img src="${lastPhoto}" alt="Hasil foto dalam frame"></div><div><h3>Hasil Sesi</h3><div class="android-note">${livePhotoAvailable?'Foto dan klip Live Photo MP4 tersimpan di tablet dan dipasangkan pada sesi Cloud.':'Foto tersimpan di Pictures/KACA-ID. Kamera ini tidak menyediakan klip Live Photo; foto tetap dapat digunakan seperti biasa.'}</div></div></div><div class="android-action-row"><button class="btn" id="again">Foto Lagi</button><button class="btn secondary" id="share">Bagikan</button><button class="btn secondary" id="cloudQr">QR & Link Web</button><button class="btn secondary" id="home">Dashboard</button></div>`));$('#again').onclick=()=>capture();$('#share').onclick=()=>native.shareLastPhoto();$('#cloudQr').onclick=()=>native.showGalleryLinks();$('#home').onclick=dashboard;const actions=$('#content .android-action-row');if(actions){actions.insertAdjacentHTML('afterbegin',`<button class="btn" id="androidQuickPrint4R">Cetak 4R</button><button class="btn secondary" id="androidQuickPrint2R">Cetak 2R</button><button class="btn secondary" id="androidQuickPrintStrip">Cetak 2R Strip</button>`);$('#androidQuickPrint4R').onclick=()=>native.printLastPhoto('4R',settings.printFit);$('#androidQuickPrint2R').onclick=()=>native.printLastPhoto('2R',settings.printFit);$('#androidQuickPrintStrip').onclick=()=>native.printLastPhoto('2R_STRIP',settings.printFit);}}};

window.kacaAndroid.onCompositeReady=(base64,mediaUri)=>{
 lastPhoto='data:image/jpeg;base64,'+base64;
 display('output',panel('Hasil Kolase Sesi Foto',`<div class="android-result"><div><h3>Kolase Foto</h3><img src="${lastPhoto}" alt="Kolase foto dari beberapa slot"></div><div><h3>Hasil Sesi</h3><div class="android-note">Kolase resolusi tinggi telah disimpan di Pictures/KACA-ID/Results. Foto tiap slot tetap tersimpan terpisah.</div><div class="android-action-row"><button class="btn" id="androidCompositePrint4R">Cetak 4R</button><button class="btn secondary" id="androidCompositePrint2R">Cetak 2R</button><button class="btn secondary" id="androidCompositePrintStrip">Cetak 2R Strip</button><button class="btn secondary" id="androidCompositeShare">Bagikan Kolase</button><button class="btn secondary" id="androidCompositeQr">QR & Link Web</button><button class="btn secondary" id="androidCompositeHome">Dashboard</button></div></div></div>`));
 $('#androidCompositePrint4R').onclick=()=>native.printLastPhoto('4R',settings.printFit);
 $('#androidCompositePrint2R').onclick=()=>native.printLastPhoto('2R',settings.printFit);
 $('#androidCompositePrintStrip').onclick=()=>native.printLastPhoto('2R_STRIP',settings.printFit);
 $('#androidCompositeShare').onclick=()=>native.shareLastPhoto();
 $('#androidCompositeQr').onclick=()=>native.showGalleryLinks();
 $('#androidCompositeHome').onclick=dashboard;
};
window.kacaAndroid.onPtpReport=(report)=>{
 try{
  const p=JSON.parse(report);const message=p.message||'Status kamera PTP diterima.';
  const reportBox=document.getElementById('androidCameraReport');
  if(reportBox){const text=document.createElement('p');text.className='notice';text.textContent=message;reportBox.prepend(text);}
  else toast(message);
 }catch(e){toast('Respons PTP gagal ditampilkan: '+e.message);}
};
const nav=document.getElementById('nav');if(nav&&!nav.querySelector('[data-page="textEditor"]')){const textButton=document.createElement('button');textButton.className='nav-item';textButton.dataset.page='textEditor';textButton.innerHTML='✎ <span>Editor Teks Foto</span>';const outputNav=nav.querySelector('[data-page="output"]');if(outputNav)outputNav.before(textButton);else nav.appendChild(textButton);}
document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>go(b.dataset.page)));
let drawerBtn=document.createElement('button');drawerBtn.id='androidDrawerToggle';drawerBtn.textContent='☰ Menu';drawerBtn.onclick=()=>document.body.classList.toggle('android-drawer-open');document.body.appendChild(drawerBtn);
$('#kacaRecoverMenu')?.addEventListener('click',dashboard);
$('#fullscreenToggle')?.addEventListener('click',()=>native.toggleFullscreen());
const installedVersion=String(native?.appVersion?.()||'').trim();
$('#version').textContent=installedVersion?('v'+installedVersion+' · Android'):'Android beta';
document.body.classList.add('android-tablet-ui');document.body.classList.remove('kaca-booting');saveNativeOptions();dashboard();
})();
