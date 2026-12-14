const fs=require('node:fs'),assert=require('node:assert/strict');
const css=fs.readFileSync('src/neo-blue.css','utf8');
const app=fs.readFileSync('src/app.js','utf8');
const main=fs.readFileSync('main.js','utf8');
const preload=fs.readFileSync('preload.js','utf8');
const backend=fs.readFileSync('backend/camera_server.py','utf8');
const html=fs.readFileSync('src/index.html','utf8');
assert.match(css,/#flowFramePanel::before\s*\{[^}]*color:#0b1e48!important/i);
assert.match(css,/-webkit-text-fill-color:#0b1e48!important/);
for(const [id,name] of Object.entries({
  rooster:'ROOSTER PERSONAL USE',amsterdam:'Amsterdam Handwriting',
  awesome:'Awesome',runiga:'Runiga',hugh:'Hugh is Life',
  priestacy:'Priestacy'
})){
  assert(app.includes('<option value="'+id+'" disabled>'), 'font option '+id);
  assert(app.includes(name), 'font label '+name);
  assert(app.includes('KACA_'+id), 'preview family '+id);
  assert(backend.includes("'"+id+"'"), 'print allowlist '+id);
  assert(main.includes(id+':'), 'import mapping '+id);
}
assert(!app.includes('id="kacaImportPrintFonts"'), 'manual import button must not exist');
assert(app.includes('listPrintFonts'), 'font auto detection must be called');
assert(app.includes('document.fonts.add(face)'));
assert(main.includes("app.getPath('userData'),'custom-print-fonts'"));
assert(main.includes('KACA_CUSTOM_FONT_DIR:printFontFolder()'));
assert(backend.includes("os.environ.get('KACA_CUSTOM_FONT_DIR'"));
assert(!main.includes("ipcMain.handle('print-fonts:import'"), 'manual font import IPC removed');
assert(main.includes("process.env.WINDIR"), 'Windows font directory autodiscovery required');
assert(backend.includes("os.environ.get('WINDIR'"), 'backend must resolve installed font files');
assert(preload.includes("ipcRenderer.invoke('print-fonts:list')"));
assert(html.includes("font-src 'self' data:"));
for(const file of ['ROOSTER PERSONAL USE.ttf','Amsterdam Handwriting.ttf','Awesome.ttf','Runiga.otf','Hugh is Life Personal Use .ttf','Priestacy.otf']){
  assert(!fs.existsSync('src/assets/'+file),'font must not ship with installer '+file);
}
console.log('PASS: dark frame title, six on-device fonts, preview/print bridge, no proprietary font assets');
