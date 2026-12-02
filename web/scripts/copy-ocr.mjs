// Copies the text reader used for identity names (tesseract.js: its web worker, engine and English
// data) into public/ocr/, so the site serves it itself (no outside CDN). Runs before dev and build.
// public/ocr/ is git-ignored.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ocr')
mkdirSync(out, { recursive: true })
const core = dirname(require.resolve('tesseract.js-core/package.json'))
const files = [
  [join(dirname(require.resolve('tesseract.js/package.json')), 'dist', 'worker.min.js'), 'worker.min.js'],
  // The engine: tesseract.js picks the build the browser supports.
  ...['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'].map((f) => [join(core, f), f]),
  // 4.0.0_best_int: the LSTM model only (about 3 MB, not 11), as accurate on the names (2026-12-02).
  [join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int', 'eng.traineddata.gz'), 'eng.traineddata.gz'],
]
for (const [from, name] of files) {
  const to = join(out, name)
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue
  copyFileSync(from, to)
}
console.log(`copy-ocr: ${files.length} files in public/ocr`)
