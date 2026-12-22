'use strict';
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const bufferPolyfill = require.resolve('buffer/');
const utilPolyfill = require.resolve('util/');

async function main() {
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
  fs.mkdirSync(destination, { recursive: true });
  fs.cpSync(source, destination, { recursive: true, force: true });

  // MindAR 1.2.5 ships the core entry as an ES module. Electron loads this
  // app from file://, so create a self-contained classic-script IIFE bundle.
  const bundle = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    globalName: 'KacaMindAR',
    platform: 'browser',
    target: ['es2020'],
    alias: { buffer: bufferPolyfill, util: utilPolyfill },
    write: false,
    minify: true,
    legalComments: 'none'
  });
  const output = path.join(destination, 'mindar-image.kaca.js');
  const bridge = '\n;window.MINDAR=window.MINDAR||{};window.MINDAR.IMAGE=window.MINDAR.IMAGE||{};Object.assign(window.MINDAR.IMAGE,KacaMindAR);\n';
  fs.writeFileSync(output, bundle.outputFiles[0].text + bridge);

  if (!fs.existsSync(output) || fs.statSync(output).size < 100000) {
    throw new Error('MindAR standalone browser bundle verification failed: ' + output);
  }
  process.stdout.write('[KACA AR] Bundled MindAR 1.2.5 as standalone IIFE (' + fs.statSync(output).size + ' bytes).\n');
}

main().catch(error => {
  process.stderr.write('[KACA AR] MindAR bundling failed: ' + (error?.stack || error) + '\n');
  process.exitCode = 1;
});
