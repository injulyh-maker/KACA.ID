(()=>{
'use strict';
const KEY='kaca.interactiveGuide.v1';
const state={enabled:true,skipped:false,manual:false,index:0,targets:[],pageRoot:null,observer:null,refreshQueued:false};
const read=()=>{try{return {...{enabled:true,skipped:false},...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch{return {enabled:true,skipped:false}}};
const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify({enabled:state.enabled,skipped:state.skipped}))}catch{}};
Object.assign(state,read());
const $=(s,r=document)=>r.querySelector(s);
const visible=el=>!!(el&&el.isConnected&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).display!=='none');
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
function labelFor(el){return clean(el.getAttribute('aria-label')||el.title||el.innerText||el.textContent||el.value||'Tombol');}
function explain(el){
 const t=labelFor(el).toLowerCase();
 const rules=[
  [/mulai sesi|photo|mulai foto/,'Memulai sesi pemotretan baru dan melanjutkan ke proses foto.'],
  [/lanjut|next/,'Melanjutkan ke tahap berikutnya dalam alur sesi foto.'],
  [/kembali|sebelumnya|back/,'Kembali ke halaman atau tahap sebelumnya.'],
  [/frame/,'Memilih atau mengatur desain frame yang digunakan pada hasil foto.'],
  [/ambil foto|capture|jepret/,'Mengambil foto menggunakan kamera yang sedang dipilih.'],
  [/ulang|retake|foto ulang/,'Mengambil ulang foto yang dipilih tanpa mengakhiri sesi.'],
  [/filter/,'Memilih tampilan warna atau efek untuk hasil foto.'],
  [/simpan|download|unduh/,'Menyimpan atau mengunduh hasil sesi foto.'],
  [/cetak|print/,'Mengirim hasil foto ke antrean atau printer.'],
  [/qr|bagikan|share/,'Membuka pilihan berbagi atau QR untuk mengakses hasil foto.'],
  [/keluar|dashboard/,'Keluar dari alur sesi atau kembali ke Dashboard.'],
  [/pilih|slot/,'Memilih item atau slot yang akan digunakan pada sesi.'],
  [/kamera/,'Mengatur atau memilih kamera untuk sesi pemotretan.']
 ];
 const hit=rules.find(([re])=>re.test(t));
 return hit?hit[1]:'Tombol ini menjalankan fungsi '+(labelFor(el)||'yang ditampilkan')+'. Tekan untuk menggunakan fitur tersebut.';
}
function ensureUI(){
 if($('#kacaGuideFloating'))return;
 const fab=document.createElement('button');fab.id='kacaGuideFloating';fab.type='button';fab.className='kaca-guide-fab';fab.innerHTML='<span class="kaca-guide-fab-icon" aria-hidden="true">?</span><span>Petunjuk</span>';fab.setAttribute('aria-label','Buka petunjuk penggunaan');
 fab.addEventListener('click',()=>{state.manual=true;state.index=0;refreshTargets();show();});
 const tip=document.createElement('section');tip.id='kacaGuideTooltip';tip.className='kaca-guide-tooltip';tip.hidden=true;tip.setAttribute('role','region');tip.setAttribute('aria-label','Petunjuk penggunaan');
 tip.innerHTML='<div class="kaca-guide-top"><span class="kaca-guide-count"></span><button type="button" class="kaca-guide-close" aria-label="Tutup petunjuk">×</button></div><strong class="kaca-guide-title"></strong><p class="kaca-guide-description"></p><div class="kaca-guide-actions"><button type="button" class="kaca-guide-skip">Skip Petunjuk</button><button type="button" class="kaca-guide-next">Next <span aria-hidden="true">→</span></button></div>';
 document.body.append(fab,tip);
 $('.kaca-guide-close',tip).addEventListener('click',hide);
 $('.kaca-guide-skip',tip).addEventListener('click',()=>{state.skipped=true;state.manual=false;persist();hide();});
 $('.kaca-guide-next',tip).addEventListener('click',next);
}
function sessionRoot(){
 if(document.body.classList.contains('photo-session-mode'))return $('.photo-session-content')||$('#content');
 return null;
}
function refreshTargets(){
 const root=sessionRoot();state.pageRoot=root;
 const fab=$('#kacaGuideFloating');if(fab)fab.hidden=!root;
 if(!root){hide();return;}
 state.targets=[...root.querySelectorAll('button,[role="button"],input[type="button"],input[type="submit"]')].filter(el=>visible(el)&&!el.closest('#kacaGuideTooltip')&&el.id!=='kacaGuideFloating'&&!el.disabled);
 if(state.index>=state.targets.length)state.index=0;
}
function place(target){
 const tip=$('#kacaGuideTooltip');if(!tip||!target)return;
 const r=target.getBoundingClientRect(),w=tip.offsetWidth||248,h=tip.offsetHeight||145,g=10;
 let left=Math.max(12,Math.min(innerWidth-w-12,r.left+(r.width-w)/2));
 let top=r.top-h-g,side='top';
 if(top<12){top=r.bottom+g;side='bottom';}
 if(top+h>innerHeight-12){top=Math.max(12,Math.min(innerHeight-h-12,r.top+(r.height-h)/2));left=r.right+w+g<=innerWidth-12?r.right+g:Math.max(12,r.left-w-g);side='side';}
 if(left+w>innerWidth-12)left=Math.max(12,r.left-w-g);
 tip.style.left=Math.round(left)+'px';tip.style.top=Math.round(top)+'px';tip.dataset.placement=side;
}
function show(){
 ensureUI();refreshTargets();
 const tip=$('#kacaGuideTooltip'),target=state.targets[state.index];
 if(!target){hide();return;}
 tip.querySelector('.kaca-guide-count').textContent='PETUNJUK '+(state.index+1)+' / '+state.targets.length;
 tip.querySelector('.kaca-guide-title').textContent=labelFor(target);
 tip.querySelector('.kaca-guide-description').textContent=explain(target);
 tip.querySelector('.kaca-guide-next').innerHTML=state.index>=state.targets.length-1?'Selesai <span aria-hidden="true">✓</span>':'Next <span aria-hidden="true">→</span>';
 tip.hidden=false;
 document.querySelectorAll('.kaca-guide-highlight').forEach(el=>el.classList.remove('kaca-guide-highlight'));
 target.classList.add('kaca-guide-highlight');
 requestAnimationFrame(()=>place(target));
}
function hide(){
 const tip=$('#kacaGuideTooltip');if(tip)tip.hidden=true;
 document.querySelectorAll('.kaca-guide-highlight').forEach(el=>el.classList.remove('kaca-guide-highlight'));
}
function next(){
 state.index++;
 if(state.index>=state.targets.length){state.manual=false;hide();return;}
 show();
}
function mountGuideSettings(){
 if(window.kacaCurrentMenu!=='sessionSettings'||!$('#content')||$('#kacaGuideSettings'))return;
 const panel=document.createElement('section');panel.id='kacaGuideSettings';panel.className='panel kaca-guide-settings';
 panel.innerHTML='<div class="eyebrow2">KACA.ID / BANTUAN</div><h3>Petunjuk Penggunaan Sesi</h3><p class="muted">Tampilkan penjelasan singkat di dekat tombol saat operator pertama kali memasuki sesi. Tombol Petunjuk tetap tersedia untuk membuka panduan manual.</p><label class="kaca-guide-setting-row"><input id="kacaGuideAutoEnabled" type="checkbox"><span><b>Aktifkan petunjuk otomatis</b><small>Jelaskan tombol dan fitur secara berurutan pada setiap halaman sesi.</small></span></label><div class="actions"><button type="button" class="btn secondary" id="kacaGuideReset">Aktifkan Ulang Panduan</button></div>';
 $('#content').append(panel);
 const input=$('#kacaGuideAutoEnabled',panel);input.checked=state.enabled&&!state.skipped;
 input.addEventListener('change',()=>{state.enabled=input.checked;state.skipped=!input.checked;state.manual=false;persist();if(input.checked){state.index=0;scheduleRefresh();}else hide();});
 $('#kacaGuideReset',panel).addEventListener('click',()=>{state.enabled=true;state.skipped=false;state.manual=false;state.index=0;persist();input.checked=true;});
}
function scheduleRefresh(){
 if(state.refreshQueued)return;state.refreshQueued=true;
 requestAnimationFrame(()=>{state.refreshQueued=false;mountGuideSettings();const root=sessionRoot();if(root!==state.pageRoot){state.index=0;refreshTargets();if(state.enabled&&!state.skipped&&!state.manual&&state.targets.length)show();else if(state.manual&&state.targets.length)show();else hide();return;}
 if(!root){hide();return;}
 if($('#kacaGuideTooltip')&&!$('#kacaGuideTooltip').hidden){refreshTargets();if(state.targets[state.index])show();else hide();}
 else if(state.enabled&&!state.skipped&&!state.manual){refreshTargets();if(state.targets.length)show();}
 });
}
function init(){
 ensureUI();
 const mo=new MutationObserver(scheduleRefresh);mo.observe(document.body,{childList:true,subtree:true});state.observer=mo;
 window.addEventListener('resize',()=>{const target=state.targets[state.index];if(target&&visible(target)&&!$('#kacaGuideTooltip').hidden)place(target);});
 window.addEventListener('scroll',()=>{const target=state.targets[state.index];if(target&&visible(target)&&!$('#kacaGuideTooltip').hidden)place(target);},true);
 scheduleRefresh();
}
window.kacaInteractiveGuide={
 open(){state.manual=true;state.index=0;show();},
 close:hide,
 enable(value){state.enabled=Boolean(value);if(state.enabled){state.skipped=false;state.manual=false;persist();state.index=0;scheduleRefresh();}else{state.skipped=true;persist();hide();}},
 reset(){state.skipped=false;state.enabled=true;state.index=0;persist();scheduleRefresh();},
 status(){return {enabled:state.enabled,skipped:state.skipped,manual:state.manual};}
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();