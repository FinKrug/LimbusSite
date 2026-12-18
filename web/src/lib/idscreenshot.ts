/**
 * Identity screenshot import: find the identity cards in a screenshot of the game's
 * Sinners > Identities screen and work out which identity each one is. Runs in the browser.
 *
 * Fitted on Finley's screenshots (2026-11-15): every readable card matched, at 2560 px wide
 * and also scaled to 1920 and 1280 as JPEG. The cards there are the wiki's card art (base
 * or Uptie III) under a gold/red/brown frame, in a grid of fixed columns.
 *
 *  1. Columns: frame pixels (bright, saturated, warm) are densest at the cards' left and right
 *     edges, so the column profile repeats with the column pitch; the left edges are the
 *     strongest phase and the card width the strongest second offset.
 *  2. Rows: between two rows of cards is a short gutter: a few empty rows with a card edge right
 *     above and below. The "SELECTED" banner and the name text can't make one. Gutters a whole
 *     number of rows apart agree; the best-supported one anchors the rows. Card height follows
 *     from the card art's shape.
 *  3. Identity: the upper part of the art (REGION: clear of the name, level and "SELECTED"
 *     banner; rarity and emblem corners masked) shrunk to GX x GY, against each identity's
 *     base and Uptie III art (scraper/identity_art.py) by per-channel normalised correlation
 *     (a dimmed card still matches), at a few small shifts. Cards cut off by the top bar match
 *     nothing well and are left out.
 */
import { readSinnerIcon, type IconRefs } from './sinnericon'
import type { Pixels } from './screenshot'

/** Card art is 537 x 827 on the wiki, and so are the cards in game. */
export const ASPECT = 827 / 537
export const GX = 24
export const GY = 16
/** x0, y0, x1, y1 as a share of the card (same as scraper/identity_art.py REGION). */
export const REGION = [0.07, 0.10, 0.93, 0.46] as const
export const SHIFTS = [-0.03, 0, 0.03]
/** Up and down a little further: on the team screen the art starts a bit above the frame's top. */
export const DY_SHIFTS = [-0.06, -0.03, 0, 0.03]
export const CONFIDENCE = { sure: 0.7, check: 0.55, margin: 0.1, checkMargin: 0.06 }

const px = (img: Pixels) => img.channels ?? 4

/** Cells of the GX x GY region that are compared (not the rarity or emblem corners). */
export const CARD_MASK: boolean[] = (() => {
  const m: boolean[] = []
  for (let j = 0; j < GY; j++) {
    for (let i = 0; i < GX; i++) {
      const x = REGION[0] + ((i + 0.5) / GX) * (REGION[2] - REGION[0])
      const y = REGION[1] + ((j + 0.5) / GY) * (REGION[3] - REGION[1])
      m.push(!((x < 0.42 && y < 0.17) || (x > 0.66 && y < 0.22)))
    }
  }
  return m
})()

/** 1 where a pixel looks like card frame: bright, saturated, warm (gold, orange, red). */
export function frameMask(img: Pixels): Uint8Array {
  const { data, width, height } = img
  const c = px(img)
  const m = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < m.length; i++, p += c) {
    const r = data[p], g = data[p + 1], b = data[p + 2]
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    if (mx > 110 && (mx - mn) / mx > 0.5 && r >= g && g >= b - 10) m[i] = 1
  }
  return m
}

export interface CardGrid {
  /** Left edge of each column, card width and height, row pitch, and the top of each row (may be < 0). */
  lefts: number[]
  width: number
  height: number
  pitch: number
  tops: number[]
  /**
   * 1 for each pixel row where the cards can be seen, 0 where something lies over them (the top bar
   * on the team screen). A card cut off by it is read from what's left of it (lib/idocr.ts: its name).
   */
  open: Uint8Array
}

/** Mean of the larger half of the values (robust to a few missing cards). */
function topHalfMean(vals: number[], min = 3): number {
  const s = [...vals].sort((a, b) => b - a)
  const k = Math.max(min, Math.floor(s.length / 2))
  let sum = 0
  for (let i = 0; i < Math.min(k, s.length); i++) sum += s[i]
  return sum / Math.min(k, s.length)
}

/** The columns: left edges and card width (frame pixels are densest at the cards' left and right edges). */
function findColumns(m: Uint8Array, W: number, H: number): { lefts: number[]; cw: number; P: number } | null {
  const col = new Float64Array(W)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) col[x] += m[y * W + x]
  let colMax = 0
  for (const v of col) colMax = Math.max(colMax, v)
  if (colMax === 0) return null
  const prof = Array.from(col, (v) => v / colMax)
  let best = { s: 0, P: 0, ph: 0 }
  for (let P = Math.floor(W / 20); P < Math.floor(W / 5); P++) {
    for (let ph = 0; ph < P; ph++) {
      const vals: number[] = []
      for (let x = ph; x < W; x += P) vals.push(prof[x])
      const s = topHalfMean(vals)
      if (s > best.s) best = { s, P, ph }
    }
  }
  const { P, ph } = best
  if (!P) return null
  let cw = 0, cwScore = -1
  // Up to 0.9 of the pitch: past that, the glow of the next column's left edge can win (gold cards).
  for (let d = Math.floor(0.6 * P); d < Math.floor(0.9 * P); d++) {
    if (ph + d >= W) break
    let s = 0, n = 0
    for (let x = ph + d; x < W; x += P) { s += prof[x]; n++ }
    if (n && s / n > cwScore) { cwScore = s / n; cw = d }
  }
  const lefts: number[] = []
  for (let x = ph; x < W; x += P) if (x + cw < W && col[x] > 0.25 * colMax) lefts.push(x)
  if (!lefts.length || !cw) return null
  // A column with few cards (a short last row, dim frames) is fainter: keep it if it continues the
  // grid and both its edges are at least a third as strong as the other columns'.
  const near = (x: number) => { let v = 0; for (let d = -3; d <= 3; d++) if (x + d >= 0 && x + d < W) v = Math.max(v, col[x + d]); return v }
  const typical = median(lefts.map((x) => Math.min(near(x), near(x + cw))))
  const strong = (x: number) => x >= 0 && x + cw < W && Math.min(near(x), near(x + cw)) >= 0.33 * typical
  for (let x = lefts[lefts.length - 1] + P; strong(x); x += P) lefts.push(x)
  for (let x = lefts[0] - P; strong(x); x -= P) lefts.unshift(x)
  // A gap in the middle (a column of red frames between gold ones): same test.
  for (let k = 1; k < lefts.length; k++) {
    const x = lefts[k - 1] + P
    if (lefts[k] - x > P / 2 && strong(x)) lefts.splice(k, 0, x)
  }
  return { lefts, cw, P }
}

/** Rows from the gutters between them (the first method; best when frames are bright). */
function rowsByGutters(m: Uint8Array, W: number, H: number, lefts: number[], cw: number, open: Uint8Array): { pitch: number; phase: number; height: number } | null {
  const ch = cw * ASPECT
  const cov = new Float64Array(H)
  const x0s = lefts.map((x) => x + Math.floor(0.12 * cw)), x1s = lefts.map((x) => x + Math.floor(0.88 * cw))
  for (let y = 0; y < H; y++) {
    if (!open[y]) continue
    let s = 0
    for (let k = 0; k < lefts.length; k++) {
      let n = 0
      for (let x = x0s[k]; x < x1s[k]; x++) n += m[y * W + x]
      s += n / (x1s[k] - x0s[k])
    }
    cov[y] = s / lefts.length
  }
  const maxOf = (a: number, b: number) => { let v = 0; for (let y = Math.max(0, a); y < Math.min(H, b); y++) v = Math.max(v, cov[y]); return v }
  const maxGap = Math.floor(0.15 * cw)
  const raw: [number, number][] = []
  for (let y = 0; y < H;) {
    if (cov[y] < 0.12 && open[y]) {
      const s = y
      while (y < H && cov[y] < 0.12) y++
      if (y - s >= 2 && y - s <= maxGap && s >= 4 && y + 4 <= H && maxOf(s - 4, s) > 0.5 && maxOf(y, y + 4) > 0.5) raw.push([s, y])
    } else y++
  }
  const gutters: [number, number][] = []
  for (const g of raw) {
    const last = gutters[gutters.length - 1]
    if (last && g[0] - last[1] < 0.1 * cw) last[1] = g[1]
    else gutters.push([g[0], g[1]])
  }
  if (gutters.length < 2) return null
  const ends = gutters.map((g) => g[1])
  const diffs: number[] = []
  for (let k = 1; k < ends.length; k++) {
    const d = ends[k] - ends[k - 1]
    if (d > ch * 0.9 && d < ch * 1.25) diffs.push(d)
  }
  if (!diffs.length) return null
  const gap = median(gutters.map((g) => g[1] - g[0]))
  const Q = Math.round(median(diffs))
  const support = (e: number) => ends.filter((f) => {
    if (f === e) return false
    const r = (f - e) / Q
    return Math.abs(r - Math.round(r)) * Q <= Math.max(3, 0.03 * Q)
  }).length
  const edge = ([s, e]: [number, number]) => maxOf(s - 4, s) + maxOf(e, e + 4)
  let anchor = gutters[0]
  for (const g of gutters) {
    const a = support(g[1]), b = support(anchor[1])
    if (a > b || (a === b && edge(g) > edge(anchor))) anchor = g
  }
  if (support(anchor[1]) < 1) return null
  return { pitch: Q, phase: ((anchor[1] % Q) + Q) % Q, height: Q - gap }
}

/**
 * Find the card grid. Columns from the frame (findColumns). Rows from brightness: down the cards'
 * middles, the gutter between two rows is darker than the cards just above and below it, so
 * "how much darker than the brightest row nearby" peaks there. That repeats with the row pitch
 * (the autocorrelation peak of the brightness); folded onto one pitch, the gutter is the peak and
 * the card top is where it ends. It works on the Sinners › Identities screen and the team screen
 * (Finley, 2026-12-02), with dimmed SELECTED cards, red and gold frames, and a short last row.
 * If that's unclear, the gutters between bright frames are tried (rowsByGutters).
 *
 * `open`: rows under a bar across the top of the screen (frame colour fills the gaps between the
 * columns there, from near the top down) are 0; cards there are read from what shows below it.
 */
export function findCardGrid(img: Pixels): CardGrid | null {
  const { width: W, height: H } = img
  const c = px(img)
  const m = frameMask(img)
  const cols = findColumns(m, W, H)
  if (!cols) return null
  const { lefts, cw, P } = cols
  // The top bar: the first run of rows whose gaps between columns are frame-coloured, if it starts near the top.
  const open = new Uint8Array(H).fill(1)
  const gapL = 0.03 * cw, gapR = P - cw - 0.03 * cw
  if (gapR - gapL >= 4 && lefts.length > 1) {
    const covered = (y: number) => {
      let n = 0, t = 0
      for (let k = 0; k + 1 < lefts.length; k++) {
        for (let x = Math.round(lefts[k] + cw + gapL); x < Math.round(lefts[k] + cw + gapR); x++) { n += m[y * W + x]; t++ }
      }
      return t > 0 && n / t > 0.3
    }
    // The bar's border and its buttons cover the gaps in several runs: close everything down to
    // the end of the last run that starts in the top 12%.
    let end = 0
    for (let y = 0; y < 0.12 * H; y++) {
      if (!covered(y)) continue
      while (y < H && covered(y)) y++
      end = y
    }
    open.fill(0, 0, end)
  }
  let y0 = 0
  while (y0 < H && !open[y0]) y0++
  // Brightness down the cards' middles (clear of the emblem at the top right).
  const B = new Float64Array(H)
  for (let y = y0; y < H; y++) {
    let s = 0, n = 0
    for (const L of lefts) {
      for (let x = Math.round(L + 0.12 * cw); x < L + 0.7 * cw; x++) {
        const p = (y * W + x) * c
        s += Math.max(img.data[p], img.data[p + 1], img.data[p + 2]); n++
      }
    }
    B[y] = n ? s / n : 0
  }
  let mean = 0
  for (let y = y0; y < H; y++) mean += B[y]
  mean /= Math.max(1, H - y0)
  let Q = 0, qBest = -Infinity
  for (let lag = Math.round(1.35 * cw); lag <= Math.min(Math.round(1.9 * cw), H - y0 - 1); lag++) {
    let s = 0
    for (let y = y0; y + lag < H; y++) s += (B[y] - mean) * (B[y + lag] - mean)
    s /= H - y0 - lag
    if (s > qBest) { qBest = s; Q = lag }
  }
  if (Q && qBest > 0) {
    const win = Math.max(2, Math.round(0.08 * Q))
    const D = new Float64Array(H)
    for (let y = y0; y < H; y++) {
      let mx = 0
      for (let d = -win; d <= win; d++) { const v = y + d >= y0 && y + d < H ? B[y + d] : 0; if (v > mx) mx = v }
      D[y] = (mx - B[y]) / (mx + 1)
    }
    const F = new Float64Array(Q)
    for (let p = 0; p < Q; p++) {
      let s = 0, n = 0
      for (let y = p; y < H; y += Q) if (y >= y0 + win && y < H - win) { s += D[y]; n++ }
      F[p] = n ? s / n : 0
    }
    let g = 0
    for (let p = 1; p < Q; p++) if (F[p] > F[g]) g = p
    const med = median(Array.from(F))
    if (F[g] - med >= 0.2) {
      const t = med + 0.5 * (F[g] - med)
      let a = g, b = g
      while (b - a < 0.15 * Q && F[(b + 1) % Q] > t) b++
      while (b - a < 0.15 * Q && F[(a - 1 + Q) % Q] > t) a--
      const phase = (b + 1) % Q
      const tops: number[] = []
      for (let y = phase - Q; y < H; y += Q) tops.push(y)
      return { lefts, width: cw, height: Q - (b - a + 1), pitch: Q, tops, open }
    }
  }
  const byGutters = rowsByGutters(m, W, H, lefts, cw, open)
  if (!byGutters) return null
  const tops: number[] = []
  for (let y = byGutters.phase - byGutters.pitch; y < H; y += byGutters.pitch) tops.push(y)
  return { lefts, width: cw, height: byGutters.height, pitch: byGutters.pitch, tops, open }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const k = Math.floor(s.length / 2)
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2
}

/** Area-average a rectangle of the image down to GX x GY RGB. */
export function sampleRect(img: Pixels, x0: number, y0: number, w: number, h: number): Float32Array {
  const { data, width, height } = img
  const c = px(img)
  const out = new Float32Array(GX * GY * 3)
  const sx = w / GX, sy = h / GY
  for (let gy = 0; gy < GY; gy++) {
    const ya = y0 + gy * sy, yb = ya + sy
    for (let gx = 0; gx < GX; gx++) {
      const xa = x0 + gx * sx, xb = xa + sx
      let r = 0, g = 0, b = 0, wsum = 0
      for (let y = Math.floor(ya); y < Math.ceil(yb); y++) {
        if (y < 0 || y >= height) continue
        const wy = Math.min(yb, y + 1) - Math.max(ya, y)
        for (let x = Math.floor(xa); x < Math.ceil(xb); x++) {
          if (x < 0 || x >= width) continue
          const wt = wy * (Math.min(xb, x + 1) - Math.max(xa, x))
          const p = (y * width + x) * c
          r += data[p] * wt; g += data[p + 1] * wt; b += data[p + 2] * wt; wsum += wt
        }
      }
      const o = (gy * GX + gx) * 3
      if (wsum > 0) { out[o] = r / wsum; out[o + 1] = g / wsum; out[o + 2] = b / wsum }
    }
  }
  return out
}

const MASK_IDX = CARD_MASK.flatMap((on, i) => (on ? [i] : []))

/**
 * The given cells (default: the masked ones), each channel centred and scaled to length 1
 * (a dot product / 3 = mean channel correlation).
 */
export function normaliseCard(f: Float32Array, idx: number[] = MASK_IDX): Float32Array {
  const n = idx.length
  const v = new Float32Array(n * 3)
  for (let ch = 0; ch < 3; ch++) {
    let mean = 0
    for (const i of idx) mean += f[i * 3 + ch]
    mean /= n
    let norm = 0
    for (let k = 0; k < n; k++) { const d = f[idx[k] * 3 + ch] - mean; v[k * 3 + ch] = d; norm += d * d }
    norm = Math.sqrt(norm) + 1e-6
    for (let k = 0; k < n; k++) v[k * 3 + ch] /= norm
  }
  return v
}

/** `raw`: the reference's GX x GY RGB cells, for comparing only the part of a card that shows. */
export interface IdentityRef { id: string; variant: 'base' | 'uptie'; v: Float32Array; raw?: Float32Array }
export interface IdentityAtlasMeta { gx: number; gy: number; cols: number; region: number[]; refs: [string, string][] }

/** The references from the atlas picture (scraper/identity_art.py). */
export function readIdentityAtlas(atlas: Pixels, meta: IdentityAtlasMeta): IdentityRef[] {
  if (meta.gx !== GX || meta.gy !== GY || meta.region.some((r, k) => Math.abs(r - REGION[k]) > 1e-9)) {
    throw new Error('identity_art.json was built with other settings than the matcher uses')
  }
  const c = px(atlas)
  return meta.refs.map(([id, variant], k) => {
    const ox = (k % meta.cols) * GX, oy = Math.floor(k / meta.cols) * GY
    const f = new Float32Array(GX * GY * 3)
    for (let y = 0; y < GY; y++) {
      for (let x = 0; x < GX; x++) {
        const p = ((oy + y) * atlas.width + ox + x) * c
        const o = (y * GX + x) * 3
        f[o] = atlas.data[p]; f[o + 1] = atlas.data[p + 1]; f[o + 2] = atlas.data[p + 2]
      }
    }
    return { id, variant: variant === 'uptie' ? 'uptie' : 'base', v: normaliseCard(f), raw: f }
  })
}

export interface CardBox { x: number; y: number; w: number; h: number }
export interface CardMatch {
  /** Where the card's art is (h: the art's full height). */
  box: CardBox
  /** The part of the card that can be seen, in screenshot rows. */
  seen: [number, number]
  /** Best identities, best first (one entry per identity). */
  candidates: { id: string; score: number }[]
  confidence: 'sure' | 'check' | 'unsure'
  /** How it was read: the art, part of the art (the rest under the top bar or off screen), or the name (lib/idocr.ts). */
  via: 'art' | 'partial' | 'name'
  /** Its name can be read (it shows) and the art alone wasn't sure: worth reading the name. */
  nameShows: boolean
  /** The frame's top and height, for finding the name. */
  frame: { y: number; h: number }
  /** Whose card it is, from the sinner icon in its corner (lib/sinnericon.ts), when that's clear. */
  sinner?: string
  /** The frame's colour, when it's clear: red for a 2-star (00) identity, gold for a 3-star (000) one. */
  tier?: FrameTier
  /** For a name several sinners share: how well the name read, as if it were one sinner's (lib/idocr.ts). */
  nameConfidence?: 'sure' | 'check' | 'unsure'
}

/**
 * A whole card: sure / check / unsure by score and margin. Part of a card (`share` of the compared
 * cells showing) is never sure, and only "check" with most of it showing and a clear winner: the
 * top of a card is mostly its frame, and a guess there is often wrong (Finley's screenshots,
 * 2026-12-02: the row cut off at the bottom). Such cards turn up whole in the next screenshot.
 */
export function confidenceOf(candidates: { score: number }[], share = 1): CardMatch['confidence'] {
  const [a, b] = candidates
  const margin = a && b ? a.score - b.score : 1
  if (!a) return 'unsure'
  if (share < 0.95) return share >= 0.7 && a.score >= 0.85 && margin >= 0.12 ? 'check' : 'unsure'
  if (a.score >= CONFIDENCE.sure && margin >= CONFIDENCE.margin) return 'sure'
  return a.score >= CONFIDENCE.check && margin >= CONFIDENCE.checkMargin ? 'check' : 'unsure'
}

/**
 * Confidence when the sinner is known from the icon, so only that sinner's identities are compared.
 * Part of a card can then be enough: tried on 115 whole cards from Finley's screenshots cut down
 * to their top 16-60% (2026-12-02), the best match with these scores was right every time.
 */
export function confidenceWithSinner(candidates: { score: number }[], share = 1): CardMatch['confidence'] {
  const [a, b] = candidates
  if (!a) return 'unsure'
  if (share >= 0.95) return confidenceOf(candidates, 1)
  const margin = b ? a.score - b.score : 1
  if (share >= 0.25 && a.score >= 0.9 && margin >= 0.2) return 'sure'
  return share >= 0.1 && a.score >= 0.8 && margin >= 0.1 ? 'check' : 'unsure'
}

/**
 * Compare a card's art with the references. `seen` limits it to the rows of the screenshot that
 * show the card: cells outside them are left out of the comparison (a card cut off by the top
 * bar or the screen's edge); with under 40% of the compared part showing, it isn't tried.
 */
export function matchCard(img: Pixels, box: CardBox, refs: IdentityRef[], top = 5, seen: [number, number] = [0, img.height], minShare = 0.4):
  { candidates: { id: string; score: number }[]; share: number } {
  const regionH = (REGION[3] - REGION[1]) * box.h
  // Cells whose middle shows (for the unshifted position).
  const idx = MASK_IDX.filter((i) => {
    const gy = Math.floor(i / GX)
    const y = box.y + REGION[1] * box.h + ((gy + 0.5) / GY) * regionH
    return y >= seen[0] && y < seen[1]
  })
  const share = idx.length / MASK_IDX.length
  if (share < minShare || !idx.length) return { candidates: [], share }
  const full = idx.length === MASK_IDX.length
  const feats: Float32Array[] = []
  for (const dx of SHIFTS) {
    for (const dy of DY_SHIFTS) {
      const x0 = box.x + (REGION[0] + dx) * box.w, y0 = box.y + (REGION[1] + dy) * box.h
      feats.push(normaliseCard(sampleRect(img, x0, y0, (REGION[2] - REGION[0]) * box.w, regionH), idx))
    }
  }
  const byId = new Map<string, number>()
  for (const r of refs) {
    const v = full || !r.raw ? r.v : normaliseCard(r.raw, idx)
    let bestS = -Infinity
    for (const f of feats) {
      let s = 0
      for (let k = 0; k < f.length; k++) s += f[k] * v[k]
      if (s > bestS) bestS = s
    }
    const score = bestS / 3
    if (score > (byId.get(r.id) ?? -Infinity)) byId.set(r.id, score)
  }
  const candidates = [...byId].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score).slice(0, top)
  return { candidates, share }
}

/** Is there a card in this slot? (A short last row leaves empty slots of dark background.) */
function hasCard(img: Pixels, x: number, w: number, y0: number, y1: number): boolean {
  const c = px(img)
  let s = 0, n = 0
  const ys = Math.max(1, Math.floor((y1 - y0) / 40)), xs = Math.max(1, Math.floor(w / 30))
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.height, Math.round(y1)); y += ys) {
    for (let xx = Math.round(x + 0.1 * w); xx < x + 0.9 * w; xx += xs) {
      const p = (y * img.width + xx) * c
      s += Math.max(img.data[p], img.data[p + 1], img.data[p + 2]); n++
    }
  }
  return n > 0 && s / n > 38
}

/**
 * Every card that shows in the screenshot, with its match. Cards are read from their art; a card
 * cut off by the top bar or the screen's edge is read from the part that shows (and checked by
 * its name, lib/idocr.ts, if that shows); one with too little showing is left out.
 */
export function readIdentityScreenshot(img: Pixels, refs: IdentityRef[], icons?: IconReader): CardMatch[] {
  const grid = findCardGrid(img)
  if (!grid) return []
  const bySinner = new Map<string, IdentityRef[]>()
  if (icons) {
    for (const r of refs) {
      const s = icons.sinnerOf.get(r.id)
      if (s) bySinner.set(s, [...(bySinner.get(s) ?? []), r])
    }
  }
  const out: CardMatch[] = []
  const artH = grid.width * ASPECT
  for (const t of grid.tops) {
    // What shows of this row: inside the screenshot and not under the top bar.
    let s0 = Math.max(0, Math.round(t)), s1 = Math.min(img.height, Math.round(t + grid.height))
    while (s0 < s1 && !grid.open[s0]) s0++
    while (s1 > s0 && !grid.open[s1 - 1]) s1--
    if (s1 - s0 < 0.2 * grid.height) continue
    // The name: right-aligned at the bottom of the card, one to three lines from about 0.6 down.
    const nameShows = s0 <= t + 0.78 * grid.height && s1 >= t + 0.95 * grid.height
    for (const x of grid.lefts) {
      if (!hasCard(img, x, grid.width, s0, s1)) continue
      const box = { x, y: t - (artH - grid.height) / 2, w: grid.width, h: artH }
      // The frame's colour rules out the other rarity.
      let tier = icons?.rarityOf ? frameTier(img, x, grid.width, t, grid.height, [s0, s1]) : null
      const fits = (r: { id: string }) => tierFits(tier, icons?.rarityOf?.get(r.id))
      let art = matchCard(img, box, refs, 5, [s0, s1])
      if (tier) {
        // The art is sure of an identity the colour rules out: the colour was misread (a glow).
        if (art.candidates[0] && confidenceOf(art.candidates, art.share) === 'sure' && !fits(art.candidates[0])) tier = null
        else art = matchCard(img, box, refs.filter(fits), 5, [s0, s1])
      }
      let { candidates, share } = art
      let confidence = candidates.length ? confidenceOf(candidates, share) : 'unsure'
      // The sinner's icon in the corner, if it shows: only that sinner's identities are compared.
      const icon = icons ? readSinnerIcon(img, x, grid.width, t, [s0, s1], icons.refs) : null
      const sinner = icon?.sure ? icon.sinner : undefined
      const mine = sinner ? bySinner.get(sinner)?.filter(fits) : undefined
      if (sinner && mine?.length) {
        const own = matchCard(img, box, mine, 5, [s0, s1], 0.1)
        if (own.candidates.length) {
          ({ candidates, share } = own)
          confidence = confidenceWithSinner(candidates, share)
          // The art alone was sure of someone else's identity: worth a look.
          const artTop = art.candidates[0]
          if (confidence === 'sure' && artTop && icons!.sinnerOf.get(artTop.id) !== sinner && confidenceOf(art.candidates, art.share) === 'sure') confidence = 'check'
        }
      }
      if (!candidates.length && !nameShows) continue
      out.push({
        box, seen: [s0, s1], candidates, confidence, via: share >= 0.95 ? 'art' : 'partial',
        nameShows: nameShows && confidence !== 'sure', frame: { y: t, h: grid.height }, ...(sinner ? { sinner } : {}), ...(tier ? { tier } : {}),
      })
    }
  }
  return out
}

/**
 * Reads the sinner icon (lib/sinnericon.ts): the references, and whose each identity is; and,
 * with `rarityOf` (each identity's stars), the frame's colour.
 */
export interface IconReader { refs: IconRefs[]; sinnerOf: ReadonlyMap<string, string>; rarityOf?: ReadonlyMap<string, number> }

export type FrameTier = 'red' | 'gold'

/** Whether an identity with `rarity` stars can have this frame: red is 2-star (or the 1-star base cards), gold not 2-star. */
export function tierFits(tier: FrameTier | null | undefined, rarity: number | undefined): boolean {
  if (!tier || rarity === undefined) return true
  return tier === 'red' ? rarity <= 2 : rarity !== 2
}

/**
 * The colour of a card's frame, from its left and right edges: red (2-star) or gold (3-star).
 * Null when it can't be told: the red frame round a card picked for the team (SELECTED), or the
 * orange glow round the one under the cursor, hide it. Measured as green / red of the brightest
 * frame pixels: about 0.25 for red frames, 0.64-0.9 for gold, 0.01 for SELECTED and 0.57-0.6
 * for the glow (Finley's screenshots, 2026-12-03).
 */
export function frameTier(img: Pixels, x: number, w: number, frameY: number, frameH: number, seen: [number, number]): FrameTier | null {
  const m = frameRatio(img, x, w, frameY, frameH, seen)
  return m === null ? null : m >= TIER.red[0] && m <= TIER.red[1] ? 'red' : m >= TIER.gold ? 'gold' : null
}

/** Green / red of a frame: red frames' range, and where gold ones start. */
export const TIER = { red: [0.15, 0.38], gold: 0.63 }

/** The median green / red of the brightest frame pixels on a card's left and right edges (null: too few). */
export function frameRatio(img: Pixels, x: number, w: number, frameY: number, frameH: number, seen: [number, number]): number | null {
  const { data, width, height } = img
  const c = px(img)
  const y0 = Math.max(0, Math.round(Math.max(seen[0], frameY + 0.15 * frameH)))
  const y1 = Math.min(height, Math.round(Math.min(seen[1], frameY + 0.95 * frameH)))
  if (y1 - y0 < 0.08 * frameH) return null
  const bright: number[] = [], ratio: number[] = []
  for (const [a, b] of [[x - 0.03 * w, x + 0.03 * w], [x + 0.97 * w, x + 1.03 * w]]) {
    const xa = Math.max(0, Math.round(a)), xb = Math.min(width, Math.round(b))
    for (let y = y0; y < y1; y++) {
      for (let xx = xa; xx < xb; xx++) {
        const p = (y * width + xx) * c
        const r = data[p], g = data[p + 1], bl = data[p + 2]
        const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl)
        if (mx > 90 && (mx - mn) / mx > 0.45 && r >= g && g >= bl - 10) { bright.push(mx); ratio.push(g / r) }
      }
    }
  }
  if (bright.length < 20) return null
  const cut = [...bright].sort((p, q) => p - q)[Math.floor(bright.length * 0.8)]
  const top = ratio.filter((_, i) => bright[i] >= cut).sort((p, q) => p - q)
  return top[Math.floor(top.length / 2)]
}

/** The identities to add: every card kept (not unsure), once each. */
export function identitiesFound(matches: CardMatch[]): string[] {
  const out = new Set<string>()
  for (const m of matches) if (m.confidence !== 'unsure' && m.candidates[0]) out.add(m.candidates[0].id)
  return [...out]
}
