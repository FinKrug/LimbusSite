/**
 * The text reader (tesseract.js), shared by the screenshot imports: identity names
 * (IdentityImport) and the boss reward screen's gifts and trials (RewardPicker, lib/trialshot.ts).
 * One worker, loaded the first time it's needed, with its engine and English data served from
 * /ocr/ (copied there by scripts/copy-ocr.mjs); the browser keeps the data after that. Calls take
 * turns, as each sets the worker's reading mode first.
 */
import type { Recognize } from '../lib/idocr'
import type { Pixels } from '../lib/screenshot'
import type { OcrLine, ReadLines } from '../lib/trialshot'

type Worker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>

/** tesseract's page segmentation modes (PSM), as strings so tesseract.js stays out of the main bundle. */
const PSM = { block: '6', line: '7', sparse: '11' } as const

let worker: Promise<Worker> | null = null
/** Has the reader been loaded (or started loading) this visit? */
export const ocrLoaded = () => worker !== null
function getWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker } = await import('tesseract.js')
    // From the site's root, not the page's folder (a gift page is /gifts/<id>/).
    const base = new URL(`${import.meta.env.BASE_URL}ocr/`, document.baseURI).href
    return createWorker('eng', 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base.replace(/\/$/, ''), gzip: true })
  })()
  worker.catch(() => { worker = null })
  return worker
}

let turn: Promise<unknown> = Promise.resolve()
/** Runs `fn` with the worker once the calls before it are done. */
function withWorker<T>(fn: (w: Worker) => Promise<T>): Promise<T> {
  const next = turn.then(async () => fn(await getWorker()))
  turn = next.catch(() => {})
  return next
}

function canvasOf(crop: Pixels): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = crop.width
  c.height = crop.height
  const rgba = crop.channels === 3 ? toRgba(crop) : new Uint8ClampedArray(crop.data)
  c.getContext('2d')!.putImageData(new ImageData(rgba, crop.width, crop.height), 0, 0)
  return c
}

function toRgba(img: Pixels): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(img.width * img.height * 4)
  for (let i = 0, j = 0; i < out.length; i += 4, j += 3) {
    out[i] = img.data[j]; out[i + 1] = img.data[j + 1]; out[i + 2] = img.data[j + 2]; out[i + 3] = 255
  }
  return out
}

/** Reads a block of text (identity names). */
export const recognizeText: Recognize = (crop) => withWorker(async (w) => {
  await w.setParameters({ tessedit_pageseg_mode: PSM.block as never })
  return (await w.recognize(canvasOf(crop))).data.text
})

/** Reads lines with where they are (the boss reward screen). */
export const readLines: ReadLines = (crop, mode) => withWorker(async (w) => {
  await w.setParameters({ tessedit_pageseg_mode: PSM[mode] as never })
  const r = await w.recognize(canvasOf(crop), {}, { blocks: true })
  return (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l): OcrLine => ({ text: l.text, ...l.bbox }))))
})

/** A picture file or paste as pixels. */
export async function pixelsOf(file: Blob): Promise<Pixels> {
  const bitmap = await createImageBitmap(file)
  const c = document.createElement('canvas')
  c.width = bitmap.width
  c.height = bitmap.height
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(bitmap, 0, 0)
  bitmap.close()
  const d = g.getImageData(0, 0, c.width, c.height)
  return { data: d.data, width: d.width, height: d.height }
}
