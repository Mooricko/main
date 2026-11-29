const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { bundleTts } = require('./bundle-tts.cjs');

const EXTENSION_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Khoroos Reader - Word-by-Word RSVP Focus Reader</title>
    <meta name="description" content="Word-by-word RSVP focus reader with middle-letter highlighting." />
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400;1,700&family=JetBrains+Mono:wght@400;500;700&family=Lexend:wght@300;400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
    <script type="module" crossorigin src="./assets/app.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index.css">
  </head>
  <body class="bg-[#0f1117] text-slate-100 antialiased selection:bg-red-500/30 selection:text-red-200">
    <div id="root"></div>
  </body>
</html>
`;

const README_TEXT = `Khoroos Reader - Chrome Extension (Manifest V3)
===================================================
How to install this extension in Google Chrome:

1. Open Google Chrome and navigate to: chrome://extensions
2. In the top-right corner, turn ON the "Developer mode" toggle.
3. Click the "Load unpacked" button in the top-left corner.
4. Select this extracted folder (the one containing manifest.json).
5. Done! Click the Extensions puzzle icon in Chrome toolbar and Pin Khoroos Reader.

How to read highlighted text from any webpage:
---------------------------------------------
- Method 1 (Quick Floating Bubble): Highlight any sentence, article, or paragraph
  on any website. A floating "⚡ Read in Khoroos Reader" pill will appear right above
  your selection. Click it to immediately open the RSVP Reader!
- Method 2 (Right-Click Menu): Highlight text, right click, and select
  "⚡ Read selected text with Khoroos Reader".
- Method 3 (Keyboard Shortcut): Highlight text and press Alt+R (Option+R on Mac).
- Method 4 (Toolbar Popup): Click the Khoroos Reader icon in your browser toolbar.
`;

function addDirectoryToZip(zipFolder, dirPath) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      addDirectoryToZip(zipFolder.folder(entry.name), fullPath);
    } else if (entry.isFile()) {
      zipFolder.file(entry.name, fs.readFileSync(fullPath));
    }
  }
}

async function prepareExtension() {
  const packFullExtension = process.argv.includes('--pack-extension');
  console.log('🚀 Finalizing production build & TTS extension bundle...');
  const rootDir = path.resolve(__dirname, '..');
  const distDir = path.join(rootDir, 'dist');
  const publicDir = path.join(rootDir, 'public');

  if (!fs.existsSync(distDir)) {
    console.error('❌ dist/ directory does not exist. Run vite build first.');
    process.exit(1);
  }

  // 0. Build canonical TTS engine bundle (public/tts-engine.bundle.js + dist/tts-engine.bundle.js)
  await bundleTts();

  // 1. Prune redundant large copies from dist/ so the build output stays lean while
  //    serving as a complete MV3 extension directory with dist/wasm/ & dist/wasm/transformers/.
  //    Vite emits unused copies of ort-wasm-*.wasm into dist/assets/ even though ortLoader.ts
  //    and kokoroEngine.ts explicitly load them from wasm/ and wasm/transformers/.
  const redundantDistPaths = [
    path.join(distDir, 'extension'),
    path.join(distDir, 'espeak-ng.wasm'),
    path.join(distDir, 'ort-wasm-simd-threaded.wasm'),
    path.join(distDir, 'ort-wasm-simd-threaded.mjs'),
    path.join(distDir, 'adhd-reader-chrome-extension-v3.zip'),
  ];
  for (const target of redundantDistPaths) {
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  }
  const distAssetsDir = path.join(distDir, 'assets');
  if (fs.existsSync(distAssetsDir)) {
    for (const entry of fs.readdirSync(distAssetsDir)) {
      if (entry.startsWith('ort-wasm-') && entry.endsWith('.wasm')) {
        fs.rmSync(path.join(distAssetsDir, entry), { force: true });
      }
    }
  }

  // 2. Write production index.html and sync runtime scripts + ONNX WASM binaries into dist/wasm/
  fs.writeFileSync(path.join(distDir, 'index.html'), EXTENSION_HTML, 'utf8');

  const pdfWorkerSrc = path.join(rootDir, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.min.mjs');
  if (fs.existsSync(pdfWorkerSrc)) {
    fs.copyFileSync(pdfWorkerSrc, path.join(distDir, 'pdf.worker.min.mjs'));
  }

  const ortDistDir = path.join(rootDir, 'node_modules', 'onnxruntime-web', 'dist');
  const ortWasmJsSrc = path.join(ortDistDir, 'ort.wasm.min.js');
  if (fs.existsSync(ortWasmJsSrc)) {
    fs.copyFileSync(ortWasmJsSrc, path.join(distDir, 'ort.min.js'));
  }

  fs.mkdirSync(path.join(distDir, 'wasm', 'transformers'), { recursive: true });

  const ortWasmBinaries = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];
  for (const binFile of ortWasmBinaries) {
    const src = path.join(ortDistDir, binFile);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(distDir, 'wasm', binFile));
      console.log('✓ Copied dist/wasm/' + binFile);
    } else {
      console.warn('⚠️ Warning: ' + binFile + ' not found in node_modules/onnxruntime-web/dist');
    }
  }

  const hfTransformersDistDir = path.join(rootDir, 'node_modules', '@huggingface', 'transformers', 'dist');
  const transformersWasmBinaries = [
    'ort-wasm-simd-threaded.jsep.wasm',
    'ort-wasm-simd-threaded.jsep.mjs',
  ];
  for (const binFile of transformersWasmBinaries) {
    const hfSrc = path.join(hfTransformersDistDir, binFile);
    const ortFallbackSrc = path.join(ortDistDir, binFile);
    const src = fs.existsSync(hfSrc) ? hfSrc : ortFallbackSrc;
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(distDir, 'wasm', 'transformers', binFile));
      console.log('✓ Copied dist/wasm/transformers/' + binFile);
    } else {
      console.warn('⚠️ Warning: ' + binFile + ' not found in @huggingface/transformers/dist or onnxruntime-web/dist');
    }
  }

  if (!packFullExtension) {
    console.log('✓ MV3 extension output ready in dist/ (wasm/ & wasm/transformers/ synced)');
    return;
  }

  // Optional full unpacked folder + ZIP emission (`node scripts/prepare-extension.cjs --pack-extension`)
  const extDir = path.join(distDir, 'extension');
  fs.mkdirSync(path.join(extDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(extDir, 'icons'), { recursive: true });
  fs.mkdirSync(path.join(extDir, 'wasm', 'transformers'), { recursive: true });

  const appJsSrc = path.join(distDir, 'assets', 'app.js');
  const appCssSrc = path.join(distDir, 'assets', 'index.css');
  if (fs.existsSync(appJsSrc)) {
    fs.copyFileSync(appJsSrc, path.join(extDir, 'assets', 'app.js'));
  }
  if (fs.existsSync(appCssSrc)) {
    fs.copyFileSync(appCssSrc, path.join(extDir, 'assets', 'app.css'));
    fs.copyFileSync(appCssSrc, path.join(extDir, 'assets', 'index.css'));
  }
  fs.writeFileSync(path.join(extDir, 'index.html'), EXTENSION_HTML, 'utf8');
  fs.writeFileSync(path.join(extDir, 'README.txt'), README_TEXT, 'utf8');

  if (fs.existsSync(pdfWorkerSrc)) {
    fs.copyFileSync(pdfWorkerSrc, path.join(extDir, 'pdf.worker.min.mjs'));
  }
  if (fs.existsSync(ortWasmJsSrc)) {
    fs.copyFileSync(ortWasmJsSrc, path.join(extDir, 'ort.min.js'));
  }

  for (const binFile of ortWasmBinaries) {
    const src = path.join(ortDistDir, binFile);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(extDir, 'wasm', binFile));
    }
  }

  for (const binFile of transformersWasmBinaries) {
    const hfSrc = path.join(hfTransformersDistDir, binFile);
    const ortFallbackSrc = path.join(ortDistDir, binFile);
    const src = fs.existsSync(hfSrc) ? hfSrc : ortFallbackSrc;
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(extDir, 'wasm', 'transformers', binFile));
    }
  }

  const filesToCopy = [
    'manifest.json',
    'background.js',
    'content.js',
    'content.css',
    'offscreen.html',
    'offscreen.js',
    'tts-engine.bundle.js',
    'espeak-ng.wasm',
    'fa_IR-amir-medium.onnx.json',
    'tiny-ava-parisa.json',
    'tiny-ava-v2.json',
  ];
  for (const file of filesToCopy) {
    const src = path.join(publicDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(extDir, file));
    }
  }

  const espeakDataSrc = path.join(publicDir, 'espeak-data');
  if (fs.existsSync(espeakDataSrc)) {
    fs.cpSync(espeakDataSrc, path.join(extDir, 'espeak-data'), { recursive: true });
  }

  const iconsSrcDir = path.join(publicDir, 'icons');
  if (fs.existsSync(iconsSrcDir)) {
    for (const icon of fs.readdirSync(iconsSrcDir)) {
      fs.copyFileSync(path.join(iconsSrcDir, icon), path.join(extDir, 'icons', icon));
    }
  }

  const zip = new JSZip();
  addDirectoryToZip(zip, extDir);
  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  const distZipPath = path.join(distDir, 'adhd-reader-chrome-extension-v3.zip');
  fs.writeFileSync(distZipPath, zipBuffer);
  console.log(`🎉 Packaged extension zip (${(zipBuffer.length / 1024).toFixed(1)} KB) to ${distZipPath}`);
}

prepareExtension().catch((err) => {
  console.error('Error preparing extension:', err);
  process.exit(1);
});
