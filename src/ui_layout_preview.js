/* KACA.ID current customer-flow layout previews for operator Appearance UI.
 * Uses the same layout class names as the real capture/filter/result screens.
 * Static placeholders prevent accessing camera/session data in settings. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.KacaLayoutPreview=api;
})(typeof window!=='undefined'?window:null,function(){
 'use strict';
 const screens={
 preview:()=>`<div class="kaca-theme-stage kaca-theme-preview photo-session-content" data-flow-step="3">
 <div class="kaca-theme-header" data-ui-part="header"><b>AMBIL FOTO (1 / 2)</b><small>Pratinjau kamera · Sesi foto</small></div>
 <div class="kaca-theme-camera-frame" data-ui-part="camera"><span class="kaca-theme-frame-label">LIVE CAMERA PREVIEW</span>
 <div class="kaca-theme-camera-controls" data-ui-part="controls">
 <span class="kaca-theme-icon kaca-theme-camera-action"><img src="assets/mirror-camera.svg" alt="" aria-hidden="true"> Balik Kamera</span><span class="kaca-theme-shutter">AMBIL FOTO</span><span class="kaca-theme-icon">↶ Ulangi</span>
 </div></div>
 <div class="kaca-theme-gallery" data-ui-part="gallery"><span>HASIL FOTO DALAM SESI</span><span class="kaca-theme-thumbnail">FOTO 1</span><span class="kaca-theme-thumbnail">FOTO 2</span></div>
 </div>`,
 frame:()=>`<div class="kaca-theme-stage kaca-theme-frame photo-session-content" data-flow-step="2">
 <div class="kaca-theme-header" data-ui-part="header"><b>PILIH FRAME FOTO</b><small>Pilih frame untuk sesi</small></div>
 <div class="kaca-theme-frame-layout"><section class="kaca-theme-frame-library" data-ui-part="cards"><strong>DAFTAR FRAME</strong><div class="kaca-theme-frame-thumbnails"><span>FRAME 1</span><span>FRAME 2</span><span>FRAME 3</span><span>FRAME 4</span></div></section><section class="kaca-theme-frame-preview"><strong>PREVIEW FRAME TERPILIH</strong><div class="kaca-theme-frame-paper"><span>FOTO 1</span><span>FOTO 2</span></div><div data-ui-part="actions" class="kaca-theme-continue">LANJUT</div></section></div>
 </div>`,
 filter:()=>`<div class="kaca-theme-stage kaca-theme-filter photo-session-content" data-flow-step="4">
 <div class="kaca-theme-header" data-ui-part="header"><b>ATUR NUANSA FOTO</b><small>Pilih foto per slot, filter, dan tulisan pada frame</small></div>
 <div class="kaca-theme-filter-layout"><section class="kaca-theme-filter-paper" data-ui-part="preview"><div class="kaca-theme-photo-slot">SLOT 1</div><div class="kaca-theme-photo-slot">SLOT 2</div><small>PREVIEW HASIL CETAK</small></section>
 <section class="kaca-theme-filter-slots"><strong>PILIH FOTO PER SLOT</strong><div>SLOT 1 · FOTO 1</div><div>SLOT 2 · FOTO 2</div><div class="kaca-theme-filter-thumb">FOTO 1</div><div class="kaca-theme-filter-thumb">FOTO 2</div></section>
 <section class="kaca-theme-filter-tools"><strong>TEKS PADA FRAME</strong><div class="kaca-theme-text-field">Nama / ucapan...</div><small>FONT · WARNA · UKURAN</small><div class="kaca-theme-range"></div><strong>PILIH FILTER</strong><div data-ui-part="cards" class="kaca-theme-filter-options"><span>Original</span><span>Sepia</span><span>Chrome</span></div><div data-ui-part="actions" class="kaca-theme-continue">LANJUT KE HASIL</div></section></div>
 </div>`,
 result:()=>`<div class="kaca-theme-stage kaca-theme-result photo-session-content" data-flow-step="5">
 <div class="kaca-theme-header" data-ui-part="header"><b>HASIL SESI KACA.ID</b><small>Foto dan Live Photo</small></div>
 <div class="kaca-theme-result-workspace"><div class="kaca-theme-result-media">
 <section class="kaca-theme-result-photo" data-ui-part="photo"><div class="kaca-theme-result-paper"><span>FOTO 1</span><span>FOTO 2</span><small>HASIL FOTO DALAM FRAME</small></div></section>
 <section class="kaca-theme-result-live" data-ui-part="live"><div class="kaca-theme-result-paper"><span>▶</span><small>LIVE PHOTO DALAM FRAME</small></div></section></div>
 <section class="kaca-theme-result-share"><div class="kaca-theme-result-qr" data-ui-part="qr"><strong>SCAN QR CODE</strong><div class="kaca-theme-qr-graphic">▦</div><small>Buka hasil digital</small></div>
 <div class="kaca-theme-result-actions" data-ui-part="actions"><div>Nomor WhatsApp · Email</div><span>WhatsApp</span><span>Email</span><span>Tambah Cetak</span></div></section></div>
 <div class="kaca-theme-result-countdown">Kembali ke Dashboard dalam 30 detik <span>SELESAI</span></div>
 </div>`
 };
 function render(screen){if(!Object.prototype.hasOwnProperty.call(screens,screen))throw new Error('Unknown theme screen '+screen);return screens[screen]();}
 return Object.freeze({render,screens:Object.freeze(Object.keys(screens))});
});
