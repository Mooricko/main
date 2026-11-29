import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  extractUrlOnServer,
  type ServerThirdPartyProxy,
} from './src/server/urlExtractor.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXTENSION_INDEX_HTML = `<!doctype html>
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

const EXTENSION_README_TXT = `Khoroos Reader - Chrome Extension (Manifest V3)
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

function resolveFirstExisting(candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function addDirectoryToZip(zipFolder: JSZip | null, dirPath: string) {
  if (!zipFolder || !fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      addDirectoryToZip(zipFolder.folder(entry.name), fullPath);
    } else if (entry.isFile()) {
      zipFolder.file(entry.name, fs.readFileSync(fullPath));
    }
  }
}

let cachedExtensionZip: Buffer | null = null;

async function buildExtensionZipOnDemand(rootDir: string): Promise<Buffer> {
  if (cachedExtensionZip) return cachedExtensionZip;

  const distDir = path.join(rootDir, 'dist');
  const publicDir = path.join(rootDir, 'public');
  const ortDistDir = path.join(rootDir, 'node_modules', 'onnxruntime-web', 'dist');
  const hfDistDir = path.join(rootDir, 'node_modules', '@huggingface', 'transformers', 'dist');
  const pdfWorkerSrc = path.join(rootDir, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.min.mjs');

  const zip = new JSZip();
  zip.file('index.html', EXTENSION_INDEX_HTML);
  zip.file('README.txt', EXTENSION_README_TXT);

  const rootPublicFiles = [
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
  for (const file of rootPublicFiles) {
    const src = resolveFirstExisting([path.join(publicDir, file), path.join(distDir, file)]);
    if (src) zip.file(file, fs.readFileSync(src));
  }

  const ortJsSrc = resolveFirstExisting([
    path.join(ortDistDir, 'ort.wasm.min.js'),
    path.join(publicDir, 'ort.min.js'),
  ]);
  if (ortJsSrc) zip.file('ort.min.js', fs.readFileSync(ortJsSrc));

  if (fs.existsSync(pdfWorkerSrc)) {
    zip.file('pdf.worker.min.mjs', fs.readFileSync(pdfWorkerSrc));
  }

  const wasmFolder = zip.folder('wasm');
  for (const bin of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
    const src = resolveFirstExisting([path.join(ortDistDir, bin), path.join(publicDir, bin)]);
    if (src && wasmFolder) wasmFolder.file(bin, fs.readFileSync(src));
  }

  const transformersFolder = wasmFolder?.folder('transformers');
  for (const bin of ['ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.mjs']) {
    const src = resolveFirstExisting([path.join(hfDistDir, bin), path.join(ortDistDir, bin)]);
    if (src && transformersFolder) transformersFolder.file(bin, fs.readFileSync(src));
  }

  const assetsFolder = zip.folder('assets');
  const appJsSrc = resolveFirstExisting([
    path.join(distDir, 'assets', 'app.js'),
    path.join(publicDir, 'extension', 'assets', 'app.js'),
  ]);
  const appCssSrc = resolveFirstExisting([
    path.join(distDir, 'assets', 'index.css'),
    path.join(publicDir, 'extension', 'assets', 'index.css'),
  ]);
  if (appJsSrc && assetsFolder) assetsFolder.file('app.js', fs.readFileSync(appJsSrc));
  if (appCssSrc && assetsFolder) {
    const css = fs.readFileSync(appCssSrc);
    assetsFolder.file('index.css', css);
    assetsFolder.file('app.css', css);
  }

  addDirectoryToZip(zip.folder('icons'), path.join(publicDir, 'icons'));
  addDirectoryToZip(zip.folder('espeak-data'), path.join(publicDir, 'espeak-data'));

  cachedExtensionZip = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return cachedExtensionZip;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(__dirname, 'dist');
  const publicDir = path.resolve(__dirname, 'public');
  const distIndexPath = path.join(distDir, 'index.html');

  const isDev =
    process.argv.includes('--dev') ||
    process.env.NODE_ENV === 'development' ||
    (process.env.NODE_ENV !== 'production' && !fs.existsSync(distIndexPath));

  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'khoroos-reader' });
  });

  // Direct backend URL extraction (GET always runs direct-only; POST supports explicit thirdPartyProxy opt-in)
  app.get('/api/extract-url', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const result = await extractUrlOnServer({ url: rawUrl });

    if (result.ok) {
      res.status(result.status).json({
        success: true,
        html: result.html,
        markdown: result.markdown,
        url: result.url,
        contentType: result.contentType,
        source: result.source,
      });
      return;
    }

    res.status(result.status).json({
      success: false,
      code: result.code,
      error: result.error,
      targetUrl: result.url,
      statusCode: result.statusCode,
    });
  });

  app.post('/api/extract-url', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      url?: unknown;
      thirdPartyProxy?: unknown;
    };
    const rawUrl = typeof body.url === 'string' ? body.url : '';
    const thirdPartyProxy: ServerThirdPartyProxy | undefined =
      body.thirdPartyProxy === 'jina' ? 'jina' : undefined;

    const result = await extractUrlOnServer({
      url: rawUrl,
      thirdPartyProxy,
    });

    if (result.ok) {
      res.status(result.status).json({
        success: true,
        html: result.html,
        markdown: result.markdown,
        url: result.url,
        contentType: result.contentType,
        source: result.source,
      });
      return;
    }

    res.status(result.status).json({
      success: false,
      code: result.code,
      error: result.error,
      targetUrl: result.url,
      statusCode: result.statusCode,
    });
  });

  // Unknown /api/* endpoints return JSON 404 rather than HTML SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'API route not found.' });
  });

  // On-demand MV3 Chrome Extension ZIP (cached in memory; avoids storing a ~30 MB zip on disk)
  app.get('/adhd-reader-chrome-extension-v3.zip', async (_req, res) => {
    try {
      const zipBuffer = await buildExtensionZipOnDemand(__dirname);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="adhd-reader-chrome-extension-v3.zip"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(zipBuffer);
    } catch (err) {
      console.error('Failed to build extension zip:', err);
      res.status(500).json({ error: 'Failed to package extension archive.' });
    }
  });

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve large WASM/MJS runtimes directly from node_modules/ & public/ so dist/ stays lean
    const ortDistDir = path.join(__dirname, 'node_modules', 'onnxruntime-web', 'dist');
    const hfDistDir = path.join(__dirname, 'node_modules', '@huggingface', 'transformers', 'dist');
    const espeakNgDistDir = path.join(__dirname, 'node_modules', 'espeak-ng', 'dist');
    const espeakPhonemizerWasmDir = path.join(__dirname, 'node_modules', 'espeak-phonemizer', 'dist', 'wasm');

    app.get('/wasm/transformers/:file', (req, res, next) => {
      const safeName = path.basename(req.params.file);
      const target = resolveFirstExisting([
        path.join(hfDistDir, safeName),
        path.join(ortDistDir, safeName),
      ]);
      if (!target) return next();
      if (safeName.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
      else if (safeName.endsWith('.mjs')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(target);
    });

    app.get('/wasm/:file', (req, res, next) => {
      const safeName = path.basename(req.params.file);
      const target = resolveFirstExisting([
        path.join(ortDistDir, safeName),
        path.join(publicDir, safeName),
      ]);
      if (!target) return next();
      if (safeName.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
      else if (safeName.endsWith('.mjs')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(target);
    });

    app.get(/^\/(ort-wasm-.*\.(?:wasm|mjs)|espeak-ng\.wasm)$/, (req, res, next) => {
      const safeName = path.basename(req.path);
      const target = resolveFirstExisting([
        path.join(ortDistDir, safeName),
        path.join(publicDir, safeName),
        path.join(espeakPhonemizerWasmDir, safeName),
        path.join(espeakNgDistDir, safeName),
      ]);
      if (!target) return next();
      if (safeName.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
      else if (safeName.endsWith('.mjs')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(target);
    });

    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          } else if (filePath.endsWith('.mjs')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          }
        },
      })
    );

    app.get('*', (_req, res) => {
      res.sendFile(distIndexPath);
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `Khoroos Reader server running on http://0.0.0.0:${port} (${isDev ? 'development' : 'production'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Khoroos Reader server:', err);
  process.exit(1);
});
