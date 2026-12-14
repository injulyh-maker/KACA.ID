const fs=require('fs');
const assert=require('assert');
const html=fs.readFileSync('src/index.html','utf8');
const ui=fs.readFileSync('src/app.js','utf8');
const backend=fs.readFileSync('backend/camera_server.py','utf8');
const manifest=require('../package.json');
assert(/^0\\.9\\.\\d+$/.test(manifest.version), 'KACA.ID release version must match 0.9.x');
assert(Number(manifest.version.split('.')[2])>=108, 'Windows v0.9.108 features must remain supported');
for(const label of ['QRIS','Harga','Analisa']){
  assert(html.includes('<span>'+label+'</span>'),label);
}
assert(!html.includes('data-page="archive"'));
assert(!html.includes('data-page="devices"'));
assert(html.includes('assets/kaca-loading-brand.png'));
assert(ui.includes("settings.retakeEnabled=$('#retakeEnabled').checked"));
assert(ui.includes("if(settings.retakeEnabled===false||!session"));
assert(ui.includes("renderPriceSettings()"));
assert(ui.includes("renderWindowsAnalytics()"));
assert(ui.includes("analyticsExportCsv"));
assert(ui.includes("window.kaca.recordExtraPrint"));
assert(ui.includes('extra_payment_invoice:extraPayment.invoice'));
assert(ui.includes('kacaDeviceMonitorStop'));
assert(backend.includes("extra_print_manager.prepare(sid,copies,data)"));
assert(backend.includes("extra_print_manager.completed(extra_transaction)"));
assert(backend.includes("extra_print_manager.failed(extra_transaction)"));
assert(backend.includes("'/api/extra-print/checkout/create'"));
console.log('Windows v0.9.97 feature wiring: OK');
