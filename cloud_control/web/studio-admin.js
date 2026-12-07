'use strict';
/* Standalone Cloud Control studio-specific analytics and superadmin storage UI.
   Uses the existing authenticated api(), text-safe node(), cell() and helpers. */
async function loadStudioDashboard(){
  const report=await api('/analytics');
  const select=$('dashboardStudio'),previous=select.value;
  clear(select);
  for(const item of report.per_booth){
    const opt=node('option',item.name);opt.value=item.booth_id;select.append(opt);
  }
  if(report.per_booth.some(b=>b.booth_id===previous))select.value=previous;
  const studio=report.per_booth.find(b=>b.booth_id===select.value);
  $('metricVisitors').textContent=num(studio?.visitors||0);
  $('metricRevenue').textContent=rp.format(studio?.revenue||0);
  $('metricEstimate').textContent=rp.format(studio?.estimated||0);
  $('trendBooth').value=select.value;
  if(studio){await loadTrend();await loadDailyStudio();}
  else {clear($('dailyRows'));$('dailySummary').textContent='Belum ada studio.';}
}
async function loadDailyStudio(){
  const booth_id=$('dashboardStudio').value;
  if(!booth_id)return;
  const query=new URLSearchParams({booth_id});
  if($('dailyFrom').value)query.set('date_from',$('dailyFrom').value);
  if($('dailyTo').value)query.set('date_to',$('dailyTo').value);
  const result=await api('/analytics/daily?'+query.toString());
  $('dailySummary').textContent=result.booth_name+' · '+result.date_from+' sampai '+result.date_to+' · '+num(result.totals.visitors)+' sesi · '+rp.format(result.totals.revenue_idr)+' pendapatan terverifikasi';
  const tbody=$('dailyRows');clear(tbody);
  for(const entry of result.daily){
    const row=document.createElement('tr');
    cell(row,entry.day);cell(row,num(entry.sessions));cell(row,rp.format(entry.verified_revenue_idr));cell(row,rp.format(entry.estimated_idr));
    tbody.append(row);
  }
}
const storageSize=b=>Number(b)>=1073741824?(Number(b)/1073741824).toFixed(2)+' GB':(Number(b||0)/1048576).toFixed(1)+' MB';
async function loadAdminStorage(){
  if(account?.role!=='superadmin')return;
  const [report,history]=await Promise.all([api('/admin/booth-storage'),api('/admin/booth-storage/history')]);
  const rows=$('adminStorageRows');clear(rows);
  for(const b of report.booths){
    const tr=document.createElement('tr');
    cell(tr,b.name);cell(tr,b.gallery_sessions+' sesi · '+storageSize(b.gallery_bytes));
    cell(tr,storageSize(b.gallery_bytes)+' / '+storageSize(b.gallery_quota_bytes));
    cell(tr,b.sessions+' sesi, '+storageSize(b.session_thumbnail_bytes));
    const actions=cell(tr,'');
    const btn=node('button',report.purge_enabled?'Bersihkan Data':'Hapus dinonaktifkan','btn alt sm');btn.type='button';
    btn.disabled=!report.purge_enabled;
    if(!report.purge_enabled)btn.title='Hanya dapat diaktifkan administrator VPS setelah backup dan prosedur pemulihan diverifikasi.';
    btn.onclick=async()=>{
      const choice=(prompt('Booth '+b.name+': ketik GALERI, SESI, atau KEDUANYA.')||'').trim().toUpperCase();
      if(!choice)return;
      if(!['GALERI','SESI','KEDUANYA'].includes(choice)){notice('Pilihan tidak valid');return;}
      const typed=prompt('Ketik nama booth persis untuk mengonfirmasi pembersihan: '+b.name);
      if(typed!==b.name){notice('Nama booth tidak cocok.');return;}
      if(!confirm('Backup privat dibuat sebelum penghapusan. Lanjutkan menghapus '+choice+' milik '+b.name+'?'))return;
      btn.disabled=true;
      try{
        const result=await api('/admin/booth-storage/'+encodeURIComponent(b.id)+'/purge',{
          method:'POST',body:JSON.stringify({confirm_name:typed,
            delete_gallery:choice==='GALERI'||choice==='KEDUANYA',
            delete_sessions:choice==='SESI'||choice==='KEDUANYA'})
        });
        notice('Pembersihan selesai; ID backup '+result.export_id+'. File gagal dihapus: '+result.media_files_failed);
        await loadAdminStorage();
      }catch(e){notice(e.message);}
      finally{btn.disabled=false;}
    };
    const view=node('button','Lihat Riwayat','btn alt sm');view.type='button';
    view.onclick=async()=>{
      try{
        const report=await api('/admin/booth-storage/'+encodeURIComponent(b.id)+'/records');
        const records=[
          ...report.sessions.map(x=>({date:x.finished_at||'',type:'Sesi '+(x.mode||''),id:x.session_id,detail:rp.format(x.verified_paid?x.amount_idr:0)})),
          ...report.gallery.map(x=>({date:new Date(x.created_at*1000).toLocaleString('id-ID'),type:'Galeri Web',id:x.session_id,detail:storageSize(x.preview_bytes+x.archive_bytes+x.video_bytes)}))
        ];
        const txt=records.slice(0,200).map(x=>x.date+' | '+x.type+' | '+x.id+' | '+x.detail).join('\\n');
        const windowText=report.booth+'\\n'+(txt||'Belum ada data')+'\\n'+report.note;
        alert(windowText);
      }catch(e){notice(e.message)}
    };
    actions.append(view,btn);rows.append(tr);
  }
  if(!report.booths.length){const tr=document.createElement('tr'),td=cell(tr,'Belum ada booth.');td.colSpan=5;rows.append(tr);}
  const historyRows=$('adminStorageHistory');clear(historyRows);
  for(const entry of history.items){
    const tr=document.createElement('tr');
    cell(tr,new Date(entry.created_at*1000).toLocaleString('id-ID'));
    cell(tr,entry.booth_name);
    cell(tr,entry.sessions_deleted+' sesi / '+entry.gallery_deleted+' galeri');
    cell(tr,entry.media_files_deleted+' file terhapus / '+entry.media_files_failed+' gagal');
    cell(tr,entry.id);historyRows.append(tr);
  }
  if(!history.items.length){const tr=document.createElement('tr'),td=cell(tr,'Belum ada catatan penghapusan.');td.colSpan=5;historyRows.append(tr);}
}
$('dashboardStudio').addEventListener('change',()=>loadStudioDashboard().catch(e=>notice(e.message)));
$('dailyReload').addEventListener('click',()=>loadDailyStudio().catch(e=>notice(e.message)));
$('adminStorageRefresh').addEventListener('click',()=>loadAdminStorage().catch(e=>notice(e.message)));
