/* KACA_ID_STUDIO_DASHBOARD_OVERLAY_V1
 * Additive UI for the existing /cloud page: does not replace its login,
 * MFA, gallery, installer, Frame Studio, price or license code.
 */
(() => {
  'use strict';
  const ID = 'kaca-production-studio-section';
  const ADMIN_ID = 'kaca-production-storage-section';
  let selected = '';
  let loaded = false;
  let lastBooths = [];
  const rp = value => 'Rp ' + Number(value || 0).toLocaleString('id-ID');
  const amount = value => Number(value || 0).toLocaleString('id-ID');
  const elt = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = String(text);
    if (cls) node.className = cls;
    return node;
  };
  const cell = (tr, value) => {
    const td = elt('td', value);
    tr.append(td);
    return td;
  };
  const localDay = () => {
    // Reporting zone matches the active Cloud Control service: UTC+08.
    const now = new Date(Date.now() + 8 * 3600000);
    return now.toISOString().slice(0, 10);
  };
  const minusDays = (iso, amount) => {
    const [y,m,d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y,m-1,d) - amount*86400000).toISOString().slice(0,10);
  };
  async function request(path) {
    const token = sessionStorage.getItem('kaca_cloud_token');
    if (!token) throw Error('Silakan login kembali ke Cloud Control.');
    const response = await fetch('/api' + path, {
      headers: {'Authorization': 'Bearer ' + token, 'Accept':'application/json'},
      credentials:'same-origin',
      cache:'no-store'
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Error((typeof body.detail === 'string' && body.detail) ||
                  'Permintaan ditolak (HTTP '+response.status+').');
    }
    return body;
  }
  const id = name => document.getElementById(name);
  function buildDashboard() {
    let root = id(ID);
    if (root) return root;
    const dashboard = id('dashboard');
    if (!dashboard) return null;
    root = elt('section', null, 'card section kaca-production-panel');
    root.id = ID;
    const title = elt('h2','Analitik Harian per Studio','section-title');
    const note = elt('p','Kartu utama di atas selalu menunjukkan hasil HARI INI untuk studio terpilih. Gunakan rentang tanggal di bawah untuk melihat rekap periode atau histori harian.','muted');
    const controls = elt('div',null,'kaca-production-controls');
    const boothLabel = elt('label','Studio');
    const booth = elt('select'); booth.id='kaca-prod-booth';
    booth.setAttribute('aria-label','Pilih studio laporan');
    boothLabel.append(booth);
    const startLabel = elt('label','Dari tanggal');
    const start = elt('input');start.type='date';start.id='kaca-prod-start';start.value=localDay();
    startLabel.append(start);
    const endLabel = elt('label','Sampai tanggal');
    const end = elt('input');end.type='date';end.id='kaca-prod-end';end.value=localDay();
    endLabel.append(end);
    const button = elt('button','Tampilkan','btn');button.type='button';button.id='kaca-prod-refresh';
    controls.append(boothLabel,startLabel,endLabel,button);
    const status = elt('p','Pilih studio untuk menampilkan laporan.','muted');status.id='kaca-prod-status';
    const summary = elt('div',null,'kaca-production-summary');summary.id='kaca-prod-summary';
    const tableWrap=elt('div',null,'tablewrap');
    const table=elt('table',null,'table');table.id='kaca-prod-table';
    const thead=elt('thead'), heading=elt('tr');
    ['Tanggal','Jumlah sesi','Terverifikasi','Estimasi'].forEach(s=>{
      const th=elt('th',s);heading.append(th);
    });
    thead.append(heading);
    table.append(thead,elt('tbody'));
    tableWrap.append(table);
    root.append(title,note,controls,status,summary,tableWrap);
    dashboard.append(root);
    booth.addEventListener('change', () => {
      selected=booth.value;
      void reloadDaily();
    });
    button.addEventListener('click', () => void reloadDaily());
    return root;
  }
  async function reloadDaily() {
    const status=id('kaca-prod-status');
    if (!status || !selected) return;
    const start=id('kaca-prod-start').value;
    const end=id('kaca-prod-end').value;
    status.textContent='Memuat data studio...';
    try {
      const qs = new URLSearchParams({booth_id:selected,date_from:start,date_to:end});
      const d=await request('/production/studio/daily?'+qs.toString());
      const summary=id('kaca-prod-summary');
      summary.replaceChildren();
      [
        ['Sesi pada periode pilihan',amount(d.totals.visitors)],
        ['Pendapatan terverifikasi pada periode pilihan',rp(d.totals.revenue_idr)],
        ['Estimasi belum terverifikasi pada periode pilihan',rp(d.totals.unverified_estimate_idr)]
      ].forEach(([label,value]) => {
        const box=elt('div',null,'kaca-production-metric');
        box.append(elt('small',label),elt('strong',value));
        summary.append(box);
      });
      const tbody=id('kaca-prod-table').querySelector('tbody');
      tbody.replaceChildren();
      d.daily.slice().reverse().forEach(entry => {
        const tr=elt('tr');
        [entry.day, amount(entry.sessions),rp(entry.verified_revenue_idr),rp(entry.estimated_idr)]
          .forEach(v=>cell(tr,v));
        tbody.append(tr);
      });
      // The headline dashboard is always a TODAY snapshot, never a 30-day
      // total. The date-filtered period totals remain in the lower panel.
      // Always request today separately so changing historical date filters
      // cannot silently turn today's KPI into lifetime or range figures.
      const today=localDay();
      const td=(start===today && end===today) ? d :
        await request('/production/studio/daily?'+new URLSearchParams({
          booth_id:selected,date_from:today,date_to:today
        }).toString());
      const visitors=id('metricVisitors'),revenue=id('metricRevenue'),estimate=id('metricEstimate');
      if (visitors) visitors.textContent=amount(td.totals.visitors);
      if (revenue) revenue.textContent=rp(td.totals.revenue_idr);
      if (estimate) estimate.textContent=rp(td.totals.unverified_estimate_idr);
      for (const [element,label] of [
        ['metricVisitors','Sesi hari ini'],
        ['metricRevenue','Pendapatan terverifikasi hari ini'],
        ['metricEstimate','Estimasi belum terverifikasi hari ini']
      ]) {
        const labelElement=id(element)?.closest('.card')?.querySelector('.statlabel');
        if (labelElement) labelElement.textContent=label;
      }
      status.textContent='Studio: '+d.booth_name+' | Rekap '+d.date_from+' sampai '+d.date_to+
        ' | Kartu utama: hari ini ('+today+'). Setiap sesi bukan pengunjung unik.';
      const trend=id('trendBooth');
      if (trend && [...trend.options].some(o=>o.value===selected)) {
        trend.value=selected;
        if (typeof loadTrend === 'function') void loadTrend().catch(()=>{});
      }
    } catch(error) {
      status.textContent='Tidak dapat memuat analitik: '+error.message;
    }
  }
  function buildAdmin() {
    let root=id(ADMIN_ID);
    if (root) return root;
    const admin=id('admin');
    if (!admin) return null;
    root=elt('section',null,'card section kaca-production-panel');
    root.id=ADMIN_ID;
    root.append(elt('h2','Monitoring Penyimpanan Booth','section-title'),
      elt('p','Kapasitas hanya menghitung arsip galeri Cloud dan thumbnail sesi; bukan keseluruhan disk PC booth. Tidak ada operasi hapus pada panel ini.','muted'));
    const refresh=elt('button','Perbarui Data','btn alt sm');
    refresh.type='button';
    refresh.addEventListener('click',()=>void reloadAdmin());
    const status=elt('p','Memuat data...','muted');status.id='kaca-prod-admin-status';
    const table=elt('table',null,'table');table.id='kaca-prod-storage';
    const head=elt('tr');
    ['Booth','Sesi','Galeri','Media Cloud','Riwayat'].forEach(v=>head.append(elt('th',v)));
    const thead=elt('thead');thead.append(head);
    table.append(thead,elt('tbody'));
    const wrapper=elt('div',null,'tablewrap');wrapper.append(table);
    const record=elt('div');record.id='kaca-prod-records';
    root.append(refresh,status,wrapper,record);
    admin.append(root);
    return root;
  }
  async function reloadAdmin() {
    const status=id('kaca-prod-admin-status');
    if (!status) return;
    status.textContent='Memuat kapasitas booth...';
    try {
      const data=await request('/production/admin/booth-storage');
      // The destructive API is installed independently and opt-in only.
      // A missing or unavailable API never enables the cleanup controls.
      let purgeAllowed=false;
      try {
        const audit=await request('/admin/booth-storage');
        purgeAllowed=audit.purge_enabled===true;
      } catch (_) { purgeAllowed=false; }
      const tbody=id('kaca-prod-storage').querySelector('tbody');tbody.replaceChildren();
      data.booths.forEach(booth => {
        const tr=elt('tr');
        cell(tr,booth.name);
        cell(tr,amount(booth.sessions));
        cell(tr,amount(booth.gallery_sessions));
        cell(tr,(Number(booth.gallery_bytes||0)/1048576).toFixed(2)+' MB');
        const td=elt('td');
        const button=elt('button','Lihat 100 data terakhir','btn alt sm');
        button.type='button';
        button.addEventListener('click',()=>void loadRecords(booth.id));
        td.append(button);
        const purgeButton=elt('button',purgeAllowed?'Bersihkan data':'Hapus nonaktif','btn alt sm');
        purgeButton.type='button';
        purgeButton.disabled=!purgeAllowed;
        purgeButton.title=purgeAllowed?
          'Pembersihan arsip dengan konfirmasi nama dan backup privat':
          'Super Admin harus memverifikasi backup dan mengaktifkan pemulihan di VPS.';
        purgeButton.style.marginLeft='8px';
        if(purgeAllowed) purgeButton.addEventListener('click',()=>void purgeBooth(booth));
        td.append(purgeButton);
        tr.append(td);tbody.append(tr);
      });
      status.textContent=data.booths.length+' booth ditemukan. '+(purgeAllowed?
        'Pembersihan tersedia hanya untuk booth offline dan disertai arsip pemulihan.':
        'Mode hanya baca — penghapusan nonaktif sampai backup diverifikasi.');
    } catch(error) {
      status.textContent='Gagal memuat: '+error.message;
    }
  }
  async function purgeBooth(booth) {
    const choice=(prompt('Pembersihan '+booth.name+'\\nKetik GALERI, SESI, atau KEDUANYA:')||'').trim().toUpperCase();
    if(!choice) return;
    if(!['GALERI','SESI','KEDUANYA'].includes(choice)) {
      alert('Pilihan tidak valid. Tidak ada data yang diubah.');
      return;
    }
    const typed=prompt('Ketik nama booth dengan PERSIS untuk konfirmasi: '+booth.name);
    if(typed!==booth.name) { alert('Nama booth berbeda. Dibatalkan.'); return; }
    if(!confirm('Bersihkan '+choice+' dari '+booth.name+'? Tautan galeri yang dihapus tidak dapat dipakai lagi. Booth wajib offline. Arsip pemulihan privat akan dibuat.')) return;
    try {
      const token=sessionStorage.getItem('kaca_cloud_token');
      if(!token) throw Error('Silakan login ulang.');
      const response=await fetch('/api/admin/booth-storage/'+encodeURIComponent(booth.id)+'/purge',{
        method:'POST',
        credentials:'same-origin',
        headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({
          confirm_name:typed,
          delete_sessions:choice==='SESI'||choice==='KEDUANYA',
          delete_gallery:choice==='GALERI'||choice==='KEDUANYA'
        }),
        cache:'no-store'
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok) throw Error(typeof result.detail==='string' ? result.detail : 'HTTP '+response.status);
      alert('Pembersihan selesai. Arsip pemulihan: '+result.export_id+
        '\\nSesi: '+result.sessions_deleted+', Galeri: '+result.gallery_deleted+
        ', Berkas dikarantina: '+result.media_files_deleted+
        ', Gagal dipindahkan: '+result.media_files_failed);
      await reloadAdmin();
    } catch(error) {
      alert('Pembersihan dibatalkan / gagal: '+error.message);
    }
  }
  async function loadRecords(boothId) {
    const target=id('kaca-prod-records');
    target.replaceChildren(elt('p','Memuat riwayat...'));
    try {
      const data=await request('/production/admin/booth-storage/'+encodeURIComponent(boothId)+'/records');
      target.replaceChildren(elt('h3','Riwayat: '+data.booth));
      for (const [title, rows, cols] of [
        ['Sesi terbaru',data.sessions,['session_id','finished_at','mode','amount_idr']],
        ['Galeri terbaru',data.gallery,['session_id','created_at','preview_bytes','archive_bytes','video_bytes']]
      ]) {
        target.append(elt('h4',title));
        const table=elt('table',null,'table'),thead=elt('thead'),head=elt('tr');
        cols.forEach(c=>head.append(elt('th',c)));
        thead.append(head);table.append(thead);
        const body=elt('tbody');
        rows.forEach(row=>{
          const tr=elt('tr');cols.forEach(c=>cell(tr,row[c]??'-'));body.append(tr);
        });
        table.append(body);
        const wrapper=elt('div',null,'tablewrap');wrapper.append(table);target.append(wrapper);
      }
    } catch(error) {
      target.replaceChildren(elt('p','Tidak dapat memuat riwayat: '+error.message));
    }
  }
  async function refresh(analytics, booths) {
    const root=buildDashboard();
    if (!root) return;
    lastBooths=Array.isArray(booths)?booths:[];
    const selector=id('kaca-prod-booth');
    const previous=selected;
    selector.replaceChildren();
    lastBooths.forEach(b=>{
      const option=elt('option',b.name);option.value=b.id;selector.append(option);
    });
    selected=lastBooths.some(b=>b.id===previous)?previous:lastBooths[0]?.id||'';
    selector.value=selected;
    if (selected) await reloadDaily();
    else id('kaca-prod-status').textContent='Belum ada booth yang dapat diakses.';
    const acct=typeof account !== 'undefined' ? account : null;
    if (acct && acct.role==='superadmin' && buildAdmin()) {
      await reloadAdmin();
    }
    loaded=true;
  }
  window.KacaStudioProduction = {refresh};
})();
