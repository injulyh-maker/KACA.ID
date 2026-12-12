const fs=require('fs'),assert=require('assert');
const ui=fs.readFileSync('src/app.js','utf8');
const css=fs.readFileSync('src/style.css','utf8');
const py=fs.readFileSync('backend/camera_server.py','utf8');
const helper=fs.readFileSync('backend/voucher_pricing.py','utf8');
const pkg=require('../package.json');
assert.match(pkg.version,/^0\.9\.111(?:-build\.\d+)?$/);
for(const item of ['voucherDiscountType','voucherDiscountValue','discount_type:','discount_value:','discount_type,discount_value','Nilai sesi voucher','voucher_face_value_idr','voucher_discount_idr','legacyVoucherCount','voucher_lama_estimasi_rp']){
 assert(ui.includes(item),'Missing voucher/analytics feature: '+item);
}
assert(py.includes('voucher_snapshot=voucher_quote(voucher,session_price_snapshot)'),'No authoritative voucher snapshot');
assert(py.includes("'session_price_idr':session_price_snapshot"),'No historical session price snapshot');
assert(helper.includes('def voucher_quote('));
assert(css.includes('height:calc(100vh - 12px)'),'Hosted QRIS kiosk remains clipped');
assert(css.includes('.qris-online-card iframe{display:block;flex:1 1 auto'),'Hosted QRIS not main viewport');
assert(!css.includes('height:min(57vh,560px)'),'Old QRIS viewport persists');
console.log('Windows v0.9.108 voucher, nominal-value analytics and hosted checkout viewport: OK');
