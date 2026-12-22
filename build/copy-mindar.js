'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (packageJson.dependencies?.['mind-ar'] !== '1.2.5') {
  throw new Error('KACA AR Beta requires the pinned mind-ar 1.2.5 production dependency.');
}
const source = path.join(root, 'node_modules', 'mind-ar', 'dist');
const entry = path.join(source, 'mindar-image.prod.js');
if (!fs.existsSync(entry)) {
  throw new Error('MindAR compiler entry is missing after npm install: ' + entry);
}
const destination = path.join(root, 'src', 'vendor', 'mind-ar', 'dist');
fs.rmSync(destination, { recursive: true, force: true });
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.cpSync(source, destination, { recursive: true, force: true });
const copiedEntry = path.join(destination, 'mindar-image.prod.js');
if (!fs.existsSync(copiedEntry) || fs.statSync(copiedEntry).size === 0) {
  throw new Error('MindAR compiler copy verification failed: ' + copiedEntry);
}
const files = fs.readdirSync(destination);
if (files.length < 2) {
  throw new Error('MindAR dist folder is incomplete; expected the compiler entry and its runtime chunks.');
}
process.stdout.write('[KACA AR] Bundled MindAR 1.2.5 locally (' + files.length + ' dist files).\n');
