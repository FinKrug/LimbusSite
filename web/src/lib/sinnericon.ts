// The sinner's icon in the top right corner of every identity card (Faust's flask with a rose,
// Gregor's wing, ...). It tells whose identity a card is even when little of the art shows, and
// settles titles that several sinners share. References: data/sinner_icons.json, the average of
// each sinner's icon over Finley's screenshots (Sinners › Identities and Teams › Identities,
// 2026-11-15 and 2026-12-02), made by sinnericon.test.ts ("makes the references").
import type { Pixels } from './screenshot'

/**
 * Where the icon is, in card widths: its middle is `cx` from the card's left edge and `cy` below
 * the top of the frame (it sits on the corner); `r` is the inside of its ring, which is coloured
 * by the card's rarity and is left out. Sampled as N x N cells, the ones inside the circle kept.
 */
export const ICON = { cx: 0.915, cy: 0.125, r: 0.11, n: 14 }
/** How sure a reading must be: its score, and its lead over the next sinner. */
export const ICON_SURE = { score: 0.6, margin: 0.15 }
const SHIFT = 0.015

const CELLS: [number, number][] = (() => {
  const out: [number, number][] = []
  for (let gy = 0; gy < ICON.n; gy++) {
    for (let gx = 0; gx < ICON.n; gx++) {
      const u = ((gx + 0.5) / ICON.n) * 2 - 1, v = ((gy + 0.5) / ICON.n) * 2 - 1
      if (u * u + v * v <= 1) out.push([u, v])
    }
  }
  return out
})()

export interface SinnerIcons {
  /** The settings the references were made with (ICON). */
  icon: typeof ICON
  /** Each sinner's icon: the cells' mean RGB, rounded. */
  sinners: Record<string, number[]>
}

/** The icon's cells (RGB) for a card at `x`, `w` wide, with its frame's top at `frameY`; null if it's off the picture. */
export function sampleIcon(img: Pixels, x: number, w: number, frameY: number, dx = 0, dy = 0): Float32Array | null {
  const { data, width, height } = img
  const c = img.channels ?? 4
  const X = x + (ICON.cx + dx) * w, Y = frameY + (ICON.cy + dy) * w, R = ICON.r * w, h = R / ICON.n
  const out = new Float32Array(CELLS.length * 3)
  for (let k = 0; k < CELLS.length; k++) {
    const [u, v] = CELLS[k]
    const xa = Math.round(X + u * R - h), xb = Math.max(xa + 1, Math.round(X + u * R + h))
    const ya = Math.round(Y + v * R - h), yb = Math.max(ya + 1, Math.round(Y + v * R + h))
    if (xa < 0 || ya < 0 || xb > width || yb > height) return null
    let r = 0, g = 0, b = 0, n = 0
    for (let y = ya; y < yb; y++) {
      for (let xx = xa; xx < xb; xx++) {
        const p = (y * width + xx) * c
        r += data[p]; g += data[p + 1]; b += data[p + 2]; n++
      }
    }
    out[k * 3] = r / n; out[k * 3 + 1] = g / n; out[k * 3 + 2] = b / n
  }
  return out
}

/** Each channel centred and scaled to length 1 (a dot product / 3 = mean channel correlation). */
export function normaliseIcon(f: ArrayLike<number>): Float32Array {
  const n = f.length / 3
  const v = new Float32Array(f.length)
  for (let ch = 0; ch < 3; ch++) {
    let mean = 0
    for (let k = 0; k < n; k++) mean += f[k * 3 + ch]
    mean /= n
    let norm = 0
    for (let k = 0; k < n; k++) { const d = f[k * 3 + ch] - mean; v[k * 3 + ch] = d; norm += d * d }
    norm = Math.sqrt(norm) + 1e-6
    for (let k = 0; k < n; k++) v[k * 3 + ch] /= norm
  }
  return v
}

export interface IconRefs { sinner: string; v: Float32Array }
export function iconRefs(icons: SinnerIcons): IconRefs[] {
  return Object.entries(icons.sinners).map(([sinner, f]) => ({ sinner, v: normaliseIcon(f) }))
}

export interface SinnerReading { sinner: string; score: number; margin: number; sure: boolean }

/**
 * Whose icon is on this card. Null if the icon isn't all in `seen` (the rows of the screenshot
 * that show the card) or not in the picture. `sure` when it's clearly one sinner's.
 */
export function readSinnerIcon(img: Pixels, x: number, w: number, frameY: number, seen: [number, number], refs: IconRefs[]): SinnerReading | null {
  const top = frameY + (ICON.cy - ICON.r - SHIFT) * w, bottom = frameY + (ICON.cy + ICON.r + SHIFT) * w
  const slack = 0.02 * w
  if (!refs.length || top < seen[0] - slack || bottom > seen[1] + slack) return null
  const best = new Map<string, number>()
  for (const dx of [-SHIFT, 0, SHIFT]) {
    for (const dy of [-SHIFT, 0, SHIFT]) {
      const raw = sampleIcon(img, x, w, frameY, dx, dy)
      if (!raw) continue
      const f = normaliseIcon(raw)
      for (const r of refs) {
        let s = 0
        for (let k = 0; k < f.length; k++) s += f[k] * r.v[k]
        s /= 3
        if (s > (best.get(r.sinner) ?? -Infinity)) best.set(r.sinner, s)
      }
    }
  }
  const ranked = [...best].sort((a, b) => b[1] - a[1])
  if (!ranked.length) return null
  const [[sinner, score], next] = ranked
  const margin = next ? score - next[1] : 1
  return { sinner, score, margin, sure: score >= ICON_SURE.score && margin >= ICON_SURE.margin }
}
