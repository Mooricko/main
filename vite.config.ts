import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'vite-no-cache-deps-plugin',
        configureServer(server) {
          server.middlewares.use((_req, res, next) => {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            next();
          });
        },
      },
      {
        name: 'vite-wasm-mime-plugin',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url && req.url.split('?')[0].endsWith('.wasm')) {
              const cleanPath = req.url.split('?')[0].replace(/^\//, '');
              const wasmFileName = path.basename(cleanPath);

              // 1. Check direct relative path under public/
              const publicPath = path.resolve(__dirname, 'public', cleanPath);
              if (fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
                res.setHeader('Content-Type', 'application/wasm');
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                return fs.createReadStream(publicPath).pipe(res);
              }

              // 2. Check @huggingface/transformers dist (for wasm/transformers/* JSEP binaries)
              if (cleanPath.startsWith('wasm/transformers/')) {
                const hfWasmPath = path.resolve(__dirname, 'node_modules/@huggingface/transformers/dist', wasmFileName);
                if (fs.existsSync(hfWasmPath)) {
                  res.setHeader('Content-Type', 'application/wasm');
                  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                  return fs.createReadStream(hfWasmPath).pipe(res);
                }
              }

              // 3. Check onnxruntime-web dist
              const ortWasmPath = path.resolve(__dirname, 'node_modules/onnxruntime-web/dist', wasmFileName);
              if (fs.existsSync(ortWasmPath)) {
                res.setHeader('Content-Type', 'application/wasm');
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                return fs.createReadStream(ortWasmPath).pipe(res);
              }

              // 4. Check espeak-phonemizer wasm
              const espeakWasmPath = path.resolve(__dirname, 'node_modules/espeak-phonemizer/dist/wasm', wasmFileName);
              if (fs.existsSync(espeakWasmPath)) {
                res.setHeader('Content-Type', 'application/wasm');
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                return fs.createReadStream(espeakWasmPath).pipe(res);
              }

              // 5. Check espeak-ng dist wasm
              const espeakNgWasmPath = path.resolve(__dirname, 'node_modules/espeak-ng/dist', wasmFileName);
              if (fs.existsSync(espeakNgWasmPath)) {
                res.setHeader('Content-Type', 'application/wasm');
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                return fs.createReadStream(espeakNgWasmPath).pipe(res);
              }

              // Prevent returning index.html for missing wasm files
              res.statusCode = 404;
              res.setHeader('Content-Type', 'text/plain');
              return res.end('WASM file not found');
            }
            if (req.url && /^\/?wasm\/(transformers\/)?ort-wasm-.*\.mjs(\?.*)?$/.test(req.url)) {
              const cleanPath = req.url.split('?')[0].replace(/^\//, '');
              const mjsFileName = path.basename(cleanPath);
              const publicMjs = path.resolve(__dirname, 'public', cleanPath);
              const hfMjs = path.resolve(__dirname, 'node_modules/@huggingface/transformers/dist', mjsFileName);
              const ortMjs = path.resolve(__dirname, 'node_modules/onnxruntime-web/dist', mjsFileName);
              const target = fs.existsSync(publicMjs)
                ? publicMjs
                : cleanPath.startsWith('wasm/transformers/') && fs.existsSync(hfMjs)
                  ? hfMjs
                  : ortMjs;
              if (fs.existsSync(target) && fs.statSync(target).isFile()) {
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
                return fs.createReadStream(target).pipe(res);
              }
            }
            if (req.url && req.url.split('?')[0].endsWith('/adhd-reader-chrome-extension-v3.zip')) {
              const distZip = path.resolve(__dirname, 'dist/adhd-reader-chrome-extension-v3.zip');
              if (fs.existsSync(distZip) && fs.statSync(distZip).isFile()) {
                res.setHeader('Content-Type', 'application/zip');
                res.setHeader('Cache-Control', 'no-store');
                return fs.createReadStream(distZip).pipe(res);
              }
            }
            next();
          });
        },
      },
      {
        name: 'vite-pdf-worker-plugin',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const reqPath = req.url ? req.url.split('?')[0] : '';
            if (reqPath.endsWith('/pdf.worker.min.mjs') || reqPath === 'pdf.worker.min.mjs') {
              const nodeModulesWorker = path.resolve(
                __dirname,
                'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs'
              );
              const publicWorker = path.resolve(__dirname, 'public/pdf.worker.min.mjs');
              const workerPath = fs.existsSync(nodeModulesWorker) ? nodeModulesWorker : publicWorker;
              if (fs.existsSync(workerPath) && fs.statSync(workerPath).isFile()) {
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                return fs.createReadStream(workerPath).pipe(res);
              }
            }
            next();
          });
        },
        closeBundle() {
          const workerSrc = path.resolve(
            __dirname,
            'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs'
          );
          const distWorkerDest = path.resolve(__dirname, 'dist/pdf.worker.min.mjs');
          if (fs.existsSync(workerSrc) && fs.existsSync(path.resolve(__dirname, 'dist'))) {
            fs.copyFileSync(workerSrc, distWorkerDest);
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        'react': path.resolve(__dirname, 'node_modules/react'),
        'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
        'kokoro-js': path.resolve(__dirname, 'node_modules/kokoro-js/dist/kokoro.web.js'),
      },
      dedupe: ['react', 'react-dom', 'react-dom/client'],
    },
    optimizeDeps: {
      entries: ['index.html'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'motion',
        'motion/react',
        'recharts',
        'canvas-confetti',
        'jszip',
        'gsap',
        'pdfjs-dist',
        'pdfjs-dist/legacy/build/pdf.mjs',
      ],
      exclude: ['onnxruntime-web', 'onnxruntime-web/wasm', 'espeak-ng', 'kokoro-js', '@huggingface/transformers'],
    },
    build: {
      outDir: 'dist',
      rollupOptions: {
        output: {
          entryFileNames: 'assets/app.js',
          chunkFileNames: 'assets/[name].js',
          assetFileNames: 'assets/[name].[ext]',
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  };
});
