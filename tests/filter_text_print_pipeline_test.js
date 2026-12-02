// KACA.ID customer text editing & final raster pipeline regression contract.
const fs=require('fs'),assert=require('assert');
const app=fs.readFileSync('src/app.js','utf8');
const backend=fs.readFileSync('backend/camera_server.py','utf8');
const preload=fs.readFileSync('preload.js','utf8');
const main=fs.readFileSync('main.js','utf8');
const mirror=fs.readFileSync('src/assets/mirror-camera.svg','utf8');

assert(preload.includes("focusTextInput: () => ipcRenderer.invoke('window:focus-text-input')"));
assert(main.includes("ipcMain.handle('window:focus-text-input'"));
assert(main.includes('mainWindow.webContents.focus()'));
assert(app.includes("textEntry.addEventListener('click',restoreTextFocus)"));
assert(app.includes('textEntry.focus({preventScroll:true})'));
assert(app.includes("print_text:getFinalPrintText()"));
assert(app.includes("const payload=buildRenderPayload()"));
assert(app.includes("if(st.still_ready&&st.print_qr_ready&&img"));
assert(!app.includes('id="resultFrameImage" src="${base}/output.jpg'));
assert(backend.includes("snapshot['print_still_ready']=True"));
assert(backend.indexOf("snapshot['print_still_ready']=True") < backend.indexOf('live_output=compose_live_output(snapshot'));
assert(backend.includes("manifest.get('print_text') and not manifest.get('print_text_rendered')"));
assert(backend.includes('if _refresh_drive_qr_output(manifest):'));
assert(mirror.includes('data:image/webp;base64,'));
assert(mirror.includes('viewBox="0 0 64 64"'));
console.log('KACA INPUT FOCUS / MIRROR IMAGE / TEXT-TO-JPEG PIPELINE: PASS');
