/**
 * E.G.O screenshot import: find the E.G.O in a screenshot of the game's Sinners > E.G.O screen and
 * work out which E.G.O each one is. Runs in the browser.
 *
 * Fitted on Finley's screenshots (2026-11-15): all 30 readable cards matched, at 2560 px wide and
 * scaled to 1920, 1280 and 960 as JPEG. Each E.G.O there is its round art inside an orange ring,
 * with the sinner's emblem on top, the grade and name plate over the bottom, and "SELECTED" across
 * the middle when it's equipped (equipped ones are also tinted yellow).
 *
 *  1. Rings: on a copy of the screenshot ~320 px wide, bright warm pixels (frameMask); every radius
 *     from 1/40 to 1/9 of the width is tried and the one whose best ring scores are highest wins. A
 *     ring scores orange on the circle (upper arc and sides; the plate hides the bottom) minus orange
 *     just inside and outside it, so the solid name plates don't count. Then the same at ~640 px for
 *     that radius, every 2 px.
 *  2. Grid: strong rings (≥ 0.6; stray rings score ≤ 0.52) give the columns and rows (positions at least two rings share);
 *     a card is a grid point with a ring found near it.
 *  1b. Thin rings: the plain Sinners > E.G.O collection screen (Finley's screenshot, 2026-12-18, 1920 px)
 *     has no orange ring, only a 1 px tan line round each E.G.O with a dark glassy band inside it, so
 *     step 1 finds next to nothing there. When it finds fewer than THIN_FALLBACK cards, the same search
 *     runs on how warm each pixel is (not a yes/no mask), scoring a ridge: warm on the circle, less so
 *     just inside and outside it. Kept if it finds more cards.
 *  3. E.G.O: REGION around the ring centre, shrunk to G x G in grey, with the emblem, banner band and
 *     plate masked, against each E.G.O's art placed the same way (scraper/ego_art.py), by normalised
 *     correlation, at small shifts. Cards cut off by the top bar or the screen's edge are left out.
 */
import { frameMask } from './idscreenshot'
import type { Pixels } from './screenshot'

export const G = 24
/** x0, y0, x1, y1 in ring radii around the ring centre (same as scraper/ego_art.py). */
export const REGION = [-0.7, -0.85, 0.7, 0.55] as const
export const SHIFTS = [-0.04, 0, 0.04]
export const CONFIDENCE = { sure: 0.75, check: 0.6, margin: 0.12, checkMargin: 0.06 }
const ANGLES = (() => {
  const out: number[] = []
  for (let d = 150; d <= 390; d += 7.5) out.push((d * Math.PI) / 180)
  return out
})()

const px = (img: Pixels) => img.channels ?? 4

/** Cells compared: inside the art, not the emblem, the "SELECTED" band or the plate. */
export const EGO_MASK: boolean[] = (() => {
  const m: boolean[] = []
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const x = REGION[0] + ((i + 0.5) / G) * (REGION[2] - REGION[0])
      const y = REGION[1] + ((j + 0.5) / G) * (REGION[3] - REGION[1])
      const inside = x * x + y * y < 0.88 * 0.88
      const emblem = Math.abs(x) < 0.32 && y < -0.62
      const banner = y > -0.24 && y < 0.26
      m.push(inside && !emblem && !banner)
    }
  }
  return m
})()
const MASK_IDX = EGO_MASK.flatMap((on, i) => (on ? [i] : []))

/** Area-average the image down to `w` px wide (RGB). */
export function shrink(img: Pixels, w: number): Pixels {
  const s = img.width / w
  const h = Math.max(1, Math.round(img.height / s))
  const c = px(img)
  const out = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * s), y1 = Math.min(img.height, Math.max(y0 + 1, Math.floor((y + 1) * s)))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * s), x1 = Math.min(img.width, Math.max(x0 + 1, Math.floor((x + 1) * s)))
      let r = 0, g = 0, b = 0, n = 0
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const p = (yy * img.width + xx) * c
          r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2]; n++
        }
      }
      const o = (y * w + x) * 3
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n
    }
  }
  return { data: out, width: w, height: h, channels: 3 }
}

/** Ring score at every `step`-th centre: on-ring orange (or warmth) minus half of it `gap` px inside and outside. */
function ringScores(m: Float32Array, md: Float32Array, W: number, H: number, r: number, gap: number, step: number): { score: Float32Array; w: number; h: number } {
  const w = Math.ceil(W / step), h = Math.ceil(H / step)
  const score = new Float32Array(w * h)
  const offs = (rad: number) => ANGLES.map((a) => [Math.round(rad * Math.cos(a)), Math.round(rad * Math.sin(a))])
  const on = offs(r), inner = offs(r - gap), outer = offs(r + gap)
  const n = ANGLES.length
  for (let j = 0; j < h; j++) {
    const cy = j * step
    for (let i = 0; i < w; i++) {
      const cx = i * step
      let a = 0, b = 0
      for (let k = 0; k < n; k++) {
        let x = cx + on[k][0], y = cy + on[k][1]
        if (x >= 0 && y >= 0 && x < W && y < H) a += md[y * W + x]
        x = cx + inner[k][0]; y = cy + inner[k][1]
        if (x >= 0 && y >= 0 && x < W && y < H) b += m[y * W + x]
        x = cx + outer[k][0]; y = cy + outer[k][1]
        if (x >= 0 && y >= 0 && x < W && y < H) b += m[y * W + x]
      }
      score[j * w + i] = (a - 0.5 * b) / n
    }
  }
  return { score, w, h }
}

function masks(img: Pixels): { m: Float32Array; md: Float32Array } {
  const raw = frameMask(img)
  const { width: W, height: H } = img
  const m = Float32Array.from(raw)
  const md = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0
      for (let dy = -1; dy <= 1 && !v; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy
          if (xx >= 0 && yy >= 0 && xx < W && yy < H && raw[yy * W + xx]) { v = 1; break }
        }
      }
      md[y * W + x] = v
    }
  }
  return { m, md }
}

/** The best few scores of a score map (to compare radii). */
function topMean(a: Float32Array, k = 30): number {
  const s = Array.from(a).sort((x, y) => y - x)
  let t = 0
  for (let i = 0; i < Math.min(k, s.length); i++) t += s[i]
  return t / Math.min(k, s.length)
}

export interface Ring { x: number; y: number; score: number }

/** Ring centres (in screenshot pixels) and the ring radius. */
export function findRings(img: Pixels): { r: number; rings: Ring[] } | null {
  // 1. coarse: radius
  const coarse = shrink(img, 320)
  const c = masks(coarse)
  let bestR = 0, best = -Infinity
  for (let r = Math.round(320 / 40); r <= Math.round(320 / 9); r++) {
    const t = topMean(ringScores(c.m, c.md, coarse.width, coarse.height, r, 2, 2).score)
    if (t > best) { best = t; bestR = r }
  }
  if (!bestR || best < 0.45) return null
  // 2. finer: positions
  const fine = shrink(img, 640)
  const f = masks(fine)
  let pick: { r: number; s: { score: Float32Array; w: number; h: number } } | null = null
  for (const r of [2 * bestR - 1, 2 * bestR, 2 * bestR + 1]) {
    const s = ringScores(f.m, f.md, fine.width, fine.height, r, 4, 2)
    if (!pick || topMean(s.score) > topMean(pick.s.score)) pick = { r, s }
  }
  const { r, s } = pick!
  const scale = img.width / fine.width
  const score = Float32Array.from(s.score)
  const rings: Ring[] = []
  const block = Math.ceil(r / 2)
  for (;;) {
    let k = 0
    for (let i = 1; i < score.length; i++) if (score[i] > score[k]) k = i
    if (score[k] < 0.45) break
    const j = Math.floor(k / s.w), i = k % s.w
    rings.push({ x: i * 2 * scale, y: j * 2 * scale, score: score[k] })
    for (let jj = Math.max(0, j - block); jj <= Math.min(s.h - 1, j + block); jj++) {
      for (let ii = Math.max(0, i - block); ii <= Math.min(s.w - 1, i + block); ii++) score[jj * s.w + ii] = -Infinity
    }
  }
  return { r: r * scale, rings }
}

/**
 * How warm each pixel is, 0..1: red over blue, for warm colours only (the collection screen's tan
 * ring line is about (155, 120, 94); the dark background and glass band are near grey).
 */
function warmth(img: Pixels): Float32Array {
  const c = px(img)
  const m = new Float32Array(img.width * img.height)
  for (let i = 0, p = 0; i < m.length; i++, p += c) {
    const r = img.data[p], g = img.data[p + 1], b = img.data[p + 2]
    // JPEG halves the line's warmth and gives near-black pixels beside it some, so dark pixels count for nothing.
    const lum = r * 0.299 + g * 0.587 + b * 0.114
    if (r >= g - 4 && g >= b - 4) m[i] = Math.min(1, Math.max(0, r - b - 6) / 40) * Math.min(1, Math.max(0, (lum - 30) / 50))
  }
  return m
}

/** Warmth and its 3 x 3 maximum (the line is ~1 px, so a centre 1 px off still lands on it). */
function warmMasks(img: Pixels): { m: Float32Array; md: Float32Array } {
  const m = warmth(img)
  const { width: W, height: H } = img
  const md = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) if (m[yy * W + xx] > v) v = m[yy * W + xx]
      }
      md[y * W + x] = v
    }
  }
  return { m, md }
}

/**
 * Thin-ring score at every `step`-th centre: the share of angles where the circle is a ridge (its
 * warmth beats both `gap` px inside and outside by `RIDGE`). A real ring is a line nearly all the
 * way round; the arcs of letters and plate edges score high on a few angles only.
 */
const RIDGE = 0.15
function lineCover(m: Float32Array, md: Float32Array, W: number, H: number, r: number, gap: number, step: number): { score: Float32Array; w: number; h: number } {
  const w = Math.ceil(W / step), h = Math.ceil(H / step)
  const score = new Float32Array(w * h)
  const offs = (rad: number) => ANGLES.map((a) => [Math.round(rad * Math.cos(a)), Math.round(rad * Math.sin(a))])
  const on = offs(r), inner = offs(r - gap), outer = offs(r + gap)
  const n = ANGLES.length
  for (let j = 0; j < h; j++) {
    const cy = j * step
    for (let i = 0; i < w; i++) {
      const cx = i * step
      let hits = 0
      for (let k = 0; k < n; k++) {
        const x = cx + on[k][0], y = cy + on[k][1]
        if (x < 0 || y < 0 || x >= W || y >= H) continue
        const xi = cx + inner[k][0], yi = cy + inner[k][1], xo = cx + outer[k][0], yo = cy + outer[k][1]
        const vi = xi >= 0 && yi >= 0 && xi < W && yi < H ? m[yi * W + xi] : 0
        const vo = xo >= 0 && yo >= 0 && xo < W && yo < H ? m[yo * W + xo] : 0
        if (md[y * W + x] - Math.max(vi, vo) > RIDGE) hits++
      }
      score[j * w + i] = hits / n
    }
  }
  return { score, w, h }
}

/**
 * Thin tan rings (step 1b): radius on a copy ~480 px wide, then positions at ~960 px. Scores are
 * given as a share of the best ring's, so the strong (0.6) and kept (0.45) limits of the orange
 * search apply: on Finley's screenshot every E.G.O scored ≥ 0.69 (the equipped one, which glows,
 * lowest) and stray rings ≤ 0.49.
 */
export function findThinRings(img: Pixels): { r: number; rings: Ring[] } | null {
  const C = Math.min(480, img.width)
  const coarse = shrink(img, C)
  const cm = warmMasks(coarse)
  let bestR = 0, best = -Infinity
  // Radii by height (MIN_RING): small circles fit the arcs of the plates' text.
  for (let r = Math.round(MIN_RING * coarse.height); r <= Math.round(coarse.height / 6); r++) {
    const t = topMean(lineCover(cm.m, cm.md, coarse.width, coarse.height, r, 2, 2).score)
    if (t > best) { best = t; bestR = r }
  }
  if (!bestR || best < 0.15) return null
  const F = Math.min(2 * C, img.width), k = F / C
  const fine = shrink(img, F)
  const fm = warmMasks(fine)
  let pick: { r: number; s: { score: Float32Array; w: number; h: number } } | null = null
  for (const r of [k * bestR - 1, k * bestR, k * bestR + 1].map(Math.round)) {
    const s = lineCover(fm.m, fm.md, fine.width, fine.height, r, 3, 2)
    if (!pick || topMean(s.score) > topMean(pick.s.score)) pick = { r, s }
  }
  const { r, s } = pick!
  const scale = (2 * img.width) / fine.width
  const score = Float32Array.from(s.score)
  let top = 0
  for (let i = 1; i < score.length; i++) if (score[i] > score[top]) top = i
  const max = score[top]
  if (max < 0.25) return null
  const rings: Ring[] = []
  const block = Math.ceil(r / 4)
  for (;;) {
    let q = 0
    for (let i = 1; i < score.length; i++) if (score[i] > score[q]) q = i
    if (score[q] < 0.35 * max) break
    const j = Math.floor(q / s.w), i = q % s.w
    rings.push({ x: i * scale, y: j * scale, score: score[q] / max })
    for (let jj = Math.max(0, j - block); jj <= Math.min(s.h - 1, j + block); jj++) {
      for (let ii = Math.max(0, i - block); ii <= Math.min(s.w - 1, i + block); ii++) score[jj * s.w + ii] = -Infinity
    }
  }
  return { r: (r * scale) / 2, rings }
}

/** Positions at least two strong rings share (within 0.3 r), averaged. */
function lattice(vals: number[], r: number): number[] {
  const sorted = [...vals].sort((a, b) => a - b)
  const groups: number[][] = []
  for (const v of sorted) {
    const last = groups[groups.length - 1]
    if (last && v - last[last.length - 1] < 0.3 * r) last.push(v)
    else groups.push([v])
  }
  return groups.filter((g) => g.length >= 2).map((g) => g.reduce((a, b) => a + b, 0) / g.length)
}

export interface EgoCard { x: number; y: number; r: number }

/** Fewer orange-ring cards than this and the thin-ring search runs too. */
export const THIN_FALLBACK = 3
/**
 * Both screens show about 3 rows of E.G.O (ring radius ≈ height / 10 on every screenshot so far),
 * so rings smaller than this share of the height are something else: on the collection screen,
 * cropped, the orange search found 12 at height / 31 in the plates' lettering.
 */
export const MIN_RING = 1 / 16

export function findEgoCards(img: Pixels): EgoCard[] {
  const o = findRings(img)
  const orange = o && o.r >= MIN_RING * img.height ? cardsFrom(img, o) : []
  if (orange.length >= THIN_FALLBACK) return orange
  const thin = cardsFrom(img, findThinRings(img))
  return thin.length > orange.length ? thin : orange
}

/** Grid points (columns and rows strong rings share) with a ring found near them. */
function cardsFrom(img: Pixels, found: { r: number; rings: Ring[] } | null): EgoCard[] {
  if (!found) return []
  const { r, rings } = found
  const strong = rings.filter((g) => g.score >= 0.6)
  const xs = lattice(strong.map((g) => g.x), r), ys = lattice(strong.map((g) => g.y), r)
  const out: EgoCard[] = []
  for (const y of ys) {
    if (y + REGION[1] * r < 0 || y + REGION[3] * r > img.height) continue
    for (const x of xs) {
      if (x + REGION[0] * r < 0 || x + REGION[2] * r > img.width) continue
      if (rings.some((g) => Math.abs(g.x - x) < 0.25 * r && Math.abs(g.y - y) < 0.25 * r)) out.push({ x, y, r })
    }
  }
  return out
}

/** G x G grey of REGION around (cx, cy), area-averaged. */
export function sampleEgo(img: Pixels, cx: number, cy: number, r: number): Float32Array {
  const { data, width, height } = img
  const c = px(img)
  const out = new Float32Array(G * G)
  const x0 = cx + REGION[0] * r, y0 = cy + REGION[1] * r
  const sx = ((REGION[2] - REGION[0]) * r) / G, sy = ((REGION[3] - REGION[1]) * r) / G
  for (let gy = 0; gy < G; gy++) {
    const ya = y0 + gy * sy, yb = ya + sy
    for (let gx = 0; gx < G; gx++) {
      const xa = x0 + gx * sx, xb = xa + sx
      let v = 0, wsum = 0
      for (let y = Math.floor(ya); y < Math.ceil(yb); y++) {
        if (y < 0 || y >= height) continue
        const wy = Math.min(yb, y + 1) - Math.max(ya, y)
        for (let x = Math.floor(xa); x < Math.ceil(xb); x++) {
          if (x < 0 || x >= width) continue
          const w = wy * (Math.min(xb, x + 1) - Math.max(xa, x))
          const p = (y * width + x) * c
          v += (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) * w; wsum += w
        }
      }
      out[gy * G + gx] = wsum > 0 ? v / wsum : 0
    }
  }
  return out
}

/** Masked cells, centred and scaled to length 1 (a dot product of two is their correlation). */
export function normaliseEgo(f: Float32Array): Float32Array {
  const v = new Float32Array(MASK_IDX.length)
  let mean = 0
  for (const i of MASK_IDX) mean += f[i]
  mean /= MASK_IDX.length
  let norm = 0
  MASK_IDX.forEach((i, k) => { const d = f[i] - mean; v[k] = d; norm += d * d })
  norm = Math.sqrt(norm) + 1e-6
  for (let k = 0; k < v.length; k++) v[k] /= norm
  return v
}

export interface EgoRef { id: string; v: Float32Array }
export interface EgoAtlasMeta { g: number; cols: number; region: number[]; place: number[]; refs: [string, string][] }

export function readEgoAtlas(atlas: Pixels, meta: EgoAtlasMeta): EgoRef[] {
  if (meta.g !== G || meta.region.some((r, k) => Math.abs(r - REGION[k]) > 1e-9)) {
    throw new Error('ego_art.json was built with other settings than the matcher uses')
  }
  const c = px(atlas)
  return meta.refs.map(([id], k) => {
    const ox = (k % meta.cols) * G, oy = Math.floor(k / meta.cols) * G
    const f = new Float32Array(G * G)
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const p = ((oy + y) * atlas.width + ox + x) * c
        f[y * G + x] = atlas.data[p] * 0.299 + atlas.data[p + 1] * 0.587 + atlas.data[p + 2] * 0.114
      }
    }
    return { id, v: normaliseEgo(f) }
  })
}

export interface EgoMatch {
  card: EgoCard
  candidates: { id: string; score: number }[]
  confidence: 'sure' | 'check' | 'unsure'
}

export function matchEgo(img: Pixels, card: EgoCard, refs: EgoRef[], top = 5): EgoMatch {
  const feats: Float32Array[] = []
  for (const dx of SHIFTS) for (const dy of SHIFTS) feats.push(normaliseEgo(sampleEgo(img, card.x + dx * card.r, card.y + dy * card.r, card.r)))
  const scored = refs.map((r) => {
    let best = -Infinity
    for (const f of feats) {
      let s = 0
      for (let k = 0; k < f.length; k++) s += f[k] * r.v[k]
      if (s > best) best = s
    }
    return { id: r.id, score: best }
  }).sort((a, b) => b.score - a.score)
  const candidates = scored.slice(0, top)
  const [a, b] = candidates
  const margin = a && b ? a.score - b.score : 1
  const confidence = !a ? 'unsure'
    : a.score >= CONFIDENCE.sure && margin >= CONFIDENCE.margin ? 'sure'
      : a.score >= CONFIDENCE.check && margin >= CONFIDENCE.checkMargin ? 'check' : 'unsure'
  return { card, candidates, confidence }
}

export function readEgoScreenshot(img: Pixels, refs: EgoRef[]): EgoMatch[] {
  return findEgoCards(img).map((c) => matchEgo(img, c, refs))
}
