/**
 * Reading an identity's name off its card (Finley, 2026-12-02: "if you can only see the bottom
 * part you can use their name"). Used for cards whose art doesn't show well enough: cut off by
 * the top bar or the edge of the screenshot. Also a second opinion for whole cards the art
 * wasn't sure about.
 *
 * The name is bright yellow text at the bottom right of the card. nameCrop keeps just the yellow
 * pixels as black on white, the OCR engine (tesseract.js, loaded only when a card needs it; see
 * components/IdentityImport.tsx) reads it, and matchTitle finds the identity titles it spells,
 * allowing for misread letters and stray marks. Titles shared by several sinners ("Heishou Pack -
 * Mao Branch") give one candidate per sinner, narrowed by the art where part of it shows.
 */
import { shortName } from './format'
import { confidenceOf, tierFits, type CardMatch } from './idscreenshot'
import type { Pixels } from './screenshot'
import type { Identity } from './types'

/** Reads text from a black-on-white picture. */
export type Recognize = (crop: Pixels) => Promise<string>

/** Scale-up for the OCR (the game's name text is about 20 px tall in a 2560 px screenshot). */
export const OCR = { scale: 3, x0: 0.015, x1: 0.975, y1: 0.985 }

/** Is this pixel the name's yellow (not the dark outline, not the art)? */
function isNameYellow(r: number, g: number, b: number): boolean {
  return r > 170 && g > 125 && b < 150 && r - b > 70 && g > 0.6 * r
}

/**
 * The name area of a card (bottom right, inside the frame), yellow kept as black on white, scaled
 * up 2x with a margin. Specks, and shapes touching the crop's edge or taller than a line of text
 * (frame lines, the gold ornament, a chain in the art), are dropped: they throw the OCR off.
 * `seen`: the rows of the screenshot that show the card.
 */
export function nameCrop(img: Pixels, x: number, w: number, frameY: number, frameH: number, seen: [number, number]): Pixels {
  const c = img.channels ?? 4
  const x0 = Math.max(0, Math.round(x + OCR.x0 * w)), x1 = Math.min(img.width, Math.round(x + OCR.x1 * w))
  const y0 = Math.max(0, Math.round(Math.max(seen[0], frameY + 0.5 * frameH)))
  const y1 = Math.min(img.height, Math.round(Math.min(seen[1], frameY + OCR.y1 * frameH)))
  const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0)
  const mask = new Uint8Array(cw * ch)
  for (let y = 0; y < ch; y++) {
    for (let xx = 0; xx < cw; xx++) {
      const p = ((y + y0) * img.width + xx + x0) * c
      if (isNameYellow(img.data[p], img.data[p + 1], img.data[p + 2])) mask[y * cw + xx] = 1
    }
  }
  // Connected shapes; keep the ones that look like letters.
  const label = new Int32Array(cw * ch).fill(-1)
  const keep: boolean[] = []
  const stack: number[] = []
  const maxH = Math.max(8, 0.4 * ch), lineH = 0.03 * frameH
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || label[i] >= 0) continue
    const id = keep.length
    let minX = cw, maxX = 0, minY = ch, maxY = 0, area = 0
    stack.push(i); label[i] = id
    while (stack.length) {
      const j = stack.pop()!
      const jx = j % cw, jy = (j - jx) / cw
      area++
      if (jx < minX) minX = jx; if (jx > maxX) maxX = jx; if (jy < minY) minY = jy; if (jy > maxY) maxY = jy
      for (const k of [j - 1, j + 1, j - cw, j + cw]) {
        if (k < 0 || k >= mask.length || !mask[k] || label[k] >= 0) continue
        if ((k === j - 1 && jx === 0) || (k === j + 1 && jx === cw - 1)) continue
        label[k] = id; stack.push(k)
      }
    }
    // Touching the bottom: the frame's ornament band. Letters cut by the sides stay (a long first line).
    const touchesBottom = maxY === ch - 1
    keep.push(!touchesBottom && maxY - minY + 1 <= maxH && area >= Math.max(4, lineH * 0.3) && maxX - minX + 1 <= 0.6 * cw)
  }
  const pad = 12
  const W = cw * OCR.scale + 2 * pad, H = ch * OCR.scale + 2 * pad
  const out = new Uint8Array(W * H * 4).fill(255)
  for (let y = 0; y < ch; y++) {
    for (let xx = 0; xx < cw; xx++) {
      const l = label[y * cw + xx]
      if (l < 0 || !keep[l]) continue
      for (let dy = 0; dy < OCR.scale; dy++) {
        for (let dx = 0; dx < OCR.scale; dx++) {
          const q = ((y * OCR.scale + dy + pad) * W + xx * OCR.scale + dx + pad) * 4
          out[q] = out[q + 1] = out[q + 2] = 0
        }
      }
    }
  }
  return { data: out, width: W, height: H, channels: 4 }
}

/** Letters and digits only, lower case ("Großhammer" → "grosshammer"). */
export function normalise(s: string): string {
  return s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')
}

/** The OCR text without the level line ("Lv 65", "Lv 01") or the base cards' "LCB Sinner" label noise. */
export function cleanOcr(text: string): string {
  return text.split('\n').filter((line) => !/^\s*l[vy]\.?\s*\d+\s*$/i.test(line.trim())).join(' ')
    .replace(/\bl[vy]\.?\s*\d{1,2}\b/gi, ' ')
}

/**
 * Edit distance from `title` to the best-matching stretch of `text` (stray marks before or after
 * the name cost nothing).
 */
export function fitDistance(title: string, text: string): number {
  const n = title.length, m = text.length
  if (!n) return 0
  let prev = new Array<number>(m + 1).fill(0)
  for (let i = 1; i <= n; i++) {
    const cur = new Array<number>(m + 1)
    cur[0] = i
    for (let j = 1; j <= m; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (title[i - 1] === text[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return Math.min(...prev)
}

export interface TitleMatch { title: string; similarity: number; ids: string[] }

/** Identity titles (names without the sinner) and who has each. */
export function titleIndex(identities: Identity[]): Map<string, { title: string; ids: string[] }> {
  const out = new Map<string, { title: string; ids: string[] }>()
  for (const i of identities) {
    const title = shortName(i)
    const key = normalise(title)
    const e = out.get(key) ?? { title, ids: [] }
    e.ids.push(i.id)
    out.set(key, e)
  }
  return out
}

/** The titles the OCR text spells best, best first (similarity 1 = exact). */
export function matchTitle(ocr: string, index: Map<string, { title: string; ids: string[] }>, min = 0.6): TitleMatch[] {
  const text = normalise(cleanOcr(ocr))
  if (text.length < 4) return []
  const out: TitleMatch[] = []
  for (const [key, e] of index) {
    // Short titles ("LCB Sinner") need a closer match: fewer letters to go wrong.
    const sim = 1 - fitDistance(key, text) / key.length
    // A long title squeezed into short text: what's missing counts too.
    const cover = Math.min(1, text.length / key.length)
    const s = sim * (0.85 + 0.15 * cover)
    if (s >= min + (key.length < 10 ? 0.1 : 0)) out.push({ title: e.title, similarity: s, ids: e.ids })
  }
  // Prefer the longest of near-equal matches ("Heishou Pack - Mao Branch Adept" over "... Mao Branch").
  return out.sort((a, b) => b.similarity - a.similarity || normalise(b.title).length - normalise(a.title).length)
}

/**
 * Settle a card from its name: the best title (and its sinners), narrowed by the art scores if
 * any part of the art was compared. Returns the updated match, or the old one if the name didn't
 * help.
 */
export function withName(m: CardMatch, ocr: string, index: Map<string, { title: string; ids: string[] }>,
  sinnerOf?: ReadonlyMap<string, string>, rarityOf?: ReadonlyMap<string, number>): CardMatch {
  let titles = matchTitle(ocr, index)
  // The sinner's icon showed: only their identities' titles. The frame's colour: only that rarity's.
  const fits = (id: string) => (!m.sinner || !sinnerOf || sinnerOf.get(id) === m.sinner) && tierFits(m.tier, rarityOf?.get(id))
  titles = titles.map((t) => ({ ...t, ids: t.ids.filter(fits) })).filter((t) => t.ids.length)
  if (!titles.length) return m
  const best = titles[0]
  // A whole-card art match that disagrees with a weak name read: keep the art.
  if (m.via === 'art' && m.confidence === 'check' && best.similarity < 0.85 && !best.ids.includes(m.candidates[0]?.id ?? '')) return m
  const art = new Map(m.candidates.map((c) => [c.id, c.score]))
  const ids = [...best.ids].sort((a, b) => (art.get(b) ?? -1) - (art.get(a) ?? -1))
  // Score: how well the name reads, plus a little for the art where it was compared.
  const candidates = ids.map((id) => ({ id, score: Math.min(1, best.similarity * 0.9 + 0.1 * Math.max(0, art.get(id) ?? 0)) }))
  // The next titles come after, so they can be picked if the name was misread (part of
  // "Edgar Family Butler" read as "Edgar Family Heir", say): any that read half as well.
  const others = matchTitle(ocr, index, 0.5).map((t) => ({ ...t, ids: t.ids.filter(fits) })).filter((t) => t.ids.length && t.title !== best.title)
  for (const t of others) {
    for (const id of t.ids) if (candidates.length < 6 && !candidates.some((c) => c.id === id)) candidates.push({ id, score: t.similarity * 0.9 })
  }
  let confidence: CardMatch['confidence']
  // How far ahead of the next-best other title it reads.
  const next = titles.find((t) => !t.ids.every((id) => best.ids.includes(id)))
  const lead = next ? best.similarity - next.similarity : 1
  // How sure the title is (whoever's it is).
  const nameConfidence: CardMatch['confidence'] = best.similarity >= 0.9 && lead >= 0.05 ? 'sure'
    : (best.similarity >= 0.78 && lead >= 0.01) || (best.similarity >= 0.62 && lead >= 0.12) ? 'check' : 'unsure'
  if (best.ids.length === 1) {
    confidence = nameConfidence
  } else {
    // Several sinners share the title: the art decides if it clearly can, else ask.
    const scored = ids.filter((id) => art.has(id)).map((id) => ({ score: art.get(id)! }))
    const byArt = scored.length >= 2 ? confidenceOf(scored, 1) : 'unsure'
    confidence = byArt === 'sure' && best.similarity >= 0.85 ? 'sure' : byArt !== 'unsure' && best.similarity >= 0.78 ? 'check' : 'unsure'
  }
  return { ...m, candidates: candidates.slice(0, 6), confidence, via: 'name', nameConfidence }
}

/**
 * Cards read from a name several sinners share, settled by the rest of the screenshot: if the other
 * cards already account for all but one of those sinners, it's that one; if there are as many such
 * cards as sinners left (two "Rosespanner Workshop Fixer" cards, two sinners have it), each sinner
 * is one of them, so both are owned whichever card is which. Those are as sure as their names read
 * ("sure" if clearly, else "check").
 */
export function settleShared(matches: CardMatch[]): CardMatch[] {
  const out = matches.map((m) => ({ ...m }))
  const shared = (m: CardMatch) => m.via === 'name' && m.confidence === 'unsure' && m.candidates.length > 1
  const known = new Set(out.filter((m) => !shared(m) && m.confidence !== 'unsure' && m.candidates[0]).map((m) => m.candidates[0].id))
  const groups = new Map<string, CardMatch[]>()
  for (const m of out) {
    if (!shared(m)) continue
    // The title's sinners: the candidates that tie with the best.
    const top = m.candidates.filter((c) => m.candidates[0].score - c.score < 0.005).map((c) => c.id).sort()
    const key = top.join('|')
    groups.set(key, [...(groups.get(key) ?? []), m])
  }
  for (const [key, cards] of groups) {
    const left = key.split('|').filter((id) => !known.has(id))
    if (!left.length || left.length !== cards.length) continue
    cards.forEach((m, k) => {
      const id = left[k]
      m.candidates = [m.candidates.find((c) => c.id === id)!, ...m.candidates.filter((c) => c.id !== id)]
      // Which card is whose may be a guess, but all of them are owned: as sure as the name reads.
      m.confidence = m.nameConfidence === 'sure' ? 'sure' : 'check'
    })
  }
  return out
}

/**
 * Read the name of every card that needs it (CardMatch.nameShows) and settle it from there.
 * `recognize` failing (no OCR here) leaves the cards as they were.
 */
export async function readNames(img: Pixels, matches: CardMatch[], identities: Identity[], recognize: Recognize): Promise<CardMatch[]> {
  const index = titleIndex(identities)
  const sinnerOf = new Map(identities.map((i) => [i.id, i.sinner as string]))
  const rarityOf = new Map(identities.flatMap((i) => (i.rarity == null ? [] : [[i.id, i.rarity] as const])))
  const out: CardMatch[] = []
  for (const m of matches) {
    if (!m.nameShows) { out.push(m); continue }
    try {
      const text = await recognize(nameCrop(img, m.box.x, m.box.w, m.frame.y, m.frame.h, m.seen))
      out.push(withName(m, text, index, sinnerOf, rarityOf))
    } catch {
      out.push(m)
    }
  }
  return settleShared(out)
}
