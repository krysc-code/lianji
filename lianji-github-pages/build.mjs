import { build } from 'esbuild';
import {prepareKittyArtwork} from './kitty-art.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('.', import.meta.url));
const version = '2026.12.09-insights.1';
const read = (path, encoding) => readFile(root + path, encoding);

// Models and the OCR runtime stay in the page; uploaded images never leave the browser.
const languages = Object.fromEntries(await Promise.all(['chi_sim', 'eng'].map(async code => [
  code, (await read(`node_modules/@tesseract.js-data/${code}/4.0.0_best_int/${code}.traineddata.gz`)).toString('base64'),
])));
const worker = await build({
  entryPoints: [root + 'src/ocr-worker.js'], bundle: true, write: false,
  format: 'iife', platform: 'browser', target: ['es2020'], minify: true,
  define: {
    __OCR_LANGUAGES__: JSON.stringify(languages),
    __OCR_WASM__: JSON.stringify((await read('node_modules/tesseract.js-core/tesseract-core-lstm.wasm')).toString('base64')),
  },
  legalComments: 'inline',
});
const core = await read('node_modules/tesseract.js-core/tesseract-core-lstm.js', 'utf8');
const workerCode = core + ';globalThis.TesseractCore=TesseractCore;\n' + worker.outputFiles[0].text;
const result = await build({
  entryPoints: [root + 'src/entry.tsx'], bundle: true, write: false,
  format: 'iife', platform: 'browser', target: ['es2020'], jsx: 'automatic', minify: true,
  define: { 'process.env.NODE_ENV': '"production"', __OCR_WORKER__: JSON.stringify(workerCode), __KITTY_HEAD__: JSON.stringify(prepareKittyArtwork(await read('public/kitty-head.svg', 'utf8'))) },
  metafile: true, legalComments: 'inline',
});
// Public source contains an empty importer, never a personal backup or screenshot.
if (Object.keys(result.metafile.inputs).some(path => /authorized-[^/]+\.json$/.test(path))) {
  throw new Error('Personal seed data must not be included in a public build.');
}
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = (await read('src/style.css', 'utf8')) + '\n' + (await read('src/phone.css', 'utf8')) + '\n' + (await read('src/theme.css', 'utf8')) + '\n' + (await read('src/ui.css', 'utf8')) + '\n' + (await read('src/training-calendar.css', 'utf8')) + '\n' + (await read('src/insights.css', 'utf8'));
const icon = await read('public/favicon.svg', 'utf8');
const license = await read('node_modules/tesseract.js/LICENSE.md', 'utf8');
const html = `<!doctype html><html lang="zh-CN" data-layout="phone"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="theme-color" content="#76549c"><meta name="lianji-build" content="${version}"><meta http-equiv="Content-Security-Policy" content="connect-src 'none'; worker-src blob:; object-src 'none'; base-uri 'none'"><title>练记 · 手机健身记录</title><link rel="icon" href="data:image/svg+xml,${encodeURIComponent(icon)}"><style>${css}</style></head><body><div id="root"></div><noscript>请启用 JavaScript 后使用练记。</noscript><script>${js}</script><!-- SheetJS CE (Apache-2.0). Local OCR: Tesseract.js, Tesseract.js-core and tessdata (Apache-2.0).\n${license.replaceAll('-->', '-- >')} --></body></html>`;

await mkdir(root + 'dist', { recursive: true });
await writeFile(root + 'dist/index.html', html);
await writeFile(root + 'dist/release.json', JSON.stringify({
  version,
  commit: process.env.GITHUB_SHA || process.env.VERCEL_GIT_COMMIT_SHA || null,
  entry: 'index.html',
  sha256: createHash('sha256').update(html).digest('hex'),
  containsPersonalData: false,
}, null, 2) + '\n');
console.log(`Built dist/index.html (${Buffer.byteLength(html)} bytes), version ${version}`);
