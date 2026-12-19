/**
 * The boss reward screen on Hard, from a screenshot: each card's E.G.O gift, its Mounting Trial and
 * Enemy Level Up (Finley, 2026-12-18: "if you need to know all of the gifts and their trials to make
 * the best choice then there should also be a screenshot feature with that as well").
 *
 * Fitted on Finley's 1920 x 1080 screenshot of 4 cards. Each card has the gift's name in a title bar
 * near the top, then lower down the trial: Enemy Level Up as big white digits in a red box at its
 * left, the trial's name, and its effect in a panel below ("Offense Level +1, Max HP +5%"). The text
 * is read with the OCR engine (tesseract.js, passed in as `read`) in bands across the whole screen,
 * as shares of its height, so the resolution and the number of cards don't matter:
 *  - titles: coloured text on dark, bright pixels kept; each line matched to a gift name, and the
 *    matches give the cards' centres;
 *  - effects: beige text on dark; the lines within a card's width, joined in reading order, read
 *    with parseTrial (so trials missing from TRIALS still work); the trial's name is a fallback;
 *  - Enemy Level Up: yellow digits on a red box, so only yellow pixels count (the box would come
 *    out black too).
 *
 * Fixes from Finley's floor 4–9 screenshots (2026-12-19: "the site only got 3 gifts from this and the
 * site usually does not get the mounting trials right either"):
 *  - A title line often starts with the card's frame bars ("| | | Imitative Generator"), which pulls
 *    its centre left, off the Enemy Level Up box. The cards sit on a fixed grid (one every
 *    SHOT.cardStep of the height, centred on the screen), so each card snaps to it.
 *  - A long name wraps onto two lines ("Microprecision Time / Accelerator"): a grid slot between
 *    found cards joins the title lines over it.
 *  - The effect panel shows 3 lines and cuts off the rest ("Max HP +40%, Damage Dealt", and on floor
 *    10+ all of Damage Dealt and Boss Max HP): the trial whose effect starts with what was read is
 *    taken, with its full effect. The name to the right of the trial's icon tells apart trials that
 *    start the same: OCR reads its words ("Growth", "Clash Power Up") but not its numerals, so the
 *    family comes from the name and the numbers from the effect.
 *  - "Pius Coin Power" is read as Plus.
 */
import { matchTitle, normalise } from './idocr'
import type { Pixels } from './screenshot'
import { TRIALS, parseTrial, readable, type Trial } from './trials'
import type { Gift } from './types'

/** A line the OCR read, in the crop's pixels. */
export interface OcrLine { text: string; x0: number; x1: number; y0: number; y1: number }
/** Reads lines of text from a black-on-white picture: scattered ('sparse') or one line ('line'). */
export type ReadLines = (crop: Pixels, mode: 'sparse' | 'line') => Promise<OcrLine[]>

export const SHOT = {
  /** Bands, as shares of the screenshot's height. */
  titles: [0.24, 0.295] as const,
  names: [0.585, 0.66] as const,
  effects: [0.655, 0.76] as const,
  /** Half a card's width, as a share of the screenshot's width (370 of 1920 px). */
  cardHalf: 0.0964,
  /** From one card's centre to the next, as a share of the height (397 of 1080 px). */
  cardStep: 0.3676,
  /** The Enemy Level Up box, from the card's centre (shares of width) and in height. */
  level: { x0: -0.093, x1: -0.048, y0: 0.61, y1: 0.66 },
  /** Text is scaled up to about twice its size in a 1080 px tall screenshot. */
  scaleAt: 1080 * 2,
  /** How bright text must be (its brightest channel). */
  bright: 150,
  /** How closely a title must spell a gift's name, and a line a trial's name. */
  giftMin: 0.72,
  trialMin: 0.75,
}

/** A part of the screenshot with the pixels `keep` picks as black on white, scaled up. */
export function textCrop(img: Pixels, x0: number, y0: number, x1: number, y1: number, keep: (r: number, g: number, b: number) => boolean, scale: number): Pixels {
  const c = img.channels ?? 4
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0))
  x1 = Math.min(img.width, Math.ceil(x1)); y1 = Math.min(img.height, Math.ceil(y1))
  const w = Math.max(1, Math.round((x1 - x0) * scale)), h = Math.max(1, Math.round((y1 - y0) * scale))
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const sy = Math.min(y1 - 1, y0 + Math.floor(y / scale))
    for (let x = 0; x < w; x++) {
      const sx = Math.min(x1 - 1, x0 + Math.floor(x / scale))
      const p = (sy * img.width + sx) * c
      const v = keep(img.data[p], img.data[p + 1], img.data[p + 2]) ? 0 : 255
      const o = (y * w + x) * 4
      out[o] = out[o + 1] = out[o + 2] = v
      out[o + 3] = 255
    }
  }
  return { data: out, width: w, height: h, channels: 4 }
}

export interface ShotCard {
  /** The gift, or null if its name couldn't be matched (`name` is what was read). */
  gift: Gift | null
  name: string
  /** The trial's effect as read (or from its name), its name if read, and Enemy Level Up. */
  effect: string | null
  trial: string | null
  level: number | null
  /** The card's centre (screenshot pixels), left to right. */
  x: number
}

/** OCR slips in the effect text: "+l" / "+I" / "+|" for "+1", "Defensa", "0ffense", "Pius". */
export function fixEffect(text: string): string {
  return text.replace(/\+\s*[lI|]/g, '+1').replace(/\bDefen\w*/gi, 'Defense').replace(/\b[O0]f+en\w*/gi, 'Offense')
    .replace(/\bP[il1|]u[s5]\b/gi, 'Plus').replace(/\bM[il1|]n[uv][s5]\b/gi, 'Minus')
    .replace(/\s+/g, ' ').trim()
}

/** A trial's family: its name without the numeral ("Clash Power Up VII" → "Clash Power Up"). */
const familyOf = (name: string) => name.replace(/\s+[IVXL]+$/, '')
const FAMILIES = [...new Set(TRIALS.map((t) => familyOf(t.name)))].sort((a, b) => b.length - a.length)

/** The family a trial name reads as. OCR gets the words right but not the numerals ("Growth xn",
 *  "Clash Power Up MI", "Body up xu"), so only the words count; the numbers come from the effect. */
export function trialFamily(text: string | null): string | null {
  const t = normalise(text ?? '')
  return FAMILIES.find((f) => t.includes(normalise(f))) ?? null
}

const partsOf = (text: string) => fixEffect(text).split(',').map((x) => x.trim()).filter(Boolean)
const sameStat = (a: string, b: string) => JSON.stringify(parseTrial(a)) === JSON.stringify(parseTrial(b))

/** The parts read are the start of a trial's effect: the panel shows 3 lines, so later parts (Damage
 *  Dealt, Boss Max HP) and the last number can be cut off. */
function startsEffect(read: string[], full: string[]): boolean {
  if (!read.length || read.length > full.length) return false
  return read.every((r, i) => sameStat(r, full[i])
    || (i === read.length - 1 && !readable(parseTrial(r)) && normalise(full[i]).startsWith(normalise(r))))
}

/**
 * The trial an effect text is: the one with exactly these numbers, else one whose effect starts with
 * what was read (the panel cuts it off). Among several: the family the name band reads, the trial it
 * names, then one offered on this floor.
 */
export function trialForEffect(text: string, opts: { nameText?: string | null; named?: string | null; floor?: number | null } = {}): Trial | null {
  const read = parseTrial(text)
  const family = trialFamily(opts.nameText ?? opts.named ?? null)
  const onFloor = (t: Trial) => opts.floor != null && opts.floor >= t.floors[0] && opts.floor <= t.floors[1]
  let list: Trial[] = []
  if (readable(read)) {
    list = TRIALS.filter((t) => JSON.stringify(parseTrial(t.effect)) === JSON.stringify(read))
    if (!list.length) list = TRIALS.filter((t) => startsEffect(partsOf(text), partsOf(t.effect)))
  } else if (family && opts.floor != null) {
    // Nothing readable in the panel: the named family's trial on this floor, if there's just one.
    const here = TRIALS.filter((t) => familyOf(t.name) === family && onFloor(t))
    if (here.length === 1) list = here
  }
  if (family) {
    const same = list.filter((t) => familyOf(t.name) === family)
    if (same.length) list = same
  }
  return list.find((t) => t.name === opts.named) ?? list.find(onFloor) ?? list[0] ?? null
}

function nameIndex(names: { name: string; id: string }[]): Map<string, { title: string; ids: string[] }> {
  const out = new Map<string, { title: string; ids: string[] }>()
  for (const n of names) {
    const key = normalise(n.name)
    if (!key) continue
    const e = out.get(key) ?? { title: n.name, ids: [] }
    e.ids.push(n.id)
    out.set(key, e)
  }
  return out
}

/** `floor`: the floor whose boss this is, to tell apart trials whose cut-off effects read the same. */
export async function readTrialScreen(img: Pixels, gifts: Gift[], read: ReadLines, opts: { floor?: number | null } = {}): Promise<ShotCard[]> {
  const W = img.width, H = img.height
  const scale = Math.max(1, SHOT.scaleAt / H)
  const bright = (r: number, g: number, b: number) => Math.max(r, g, b) > SHOT.bright
  // The Enemy Level Up digits: yellow (about 247, 192, 0), not the box's red or the label's beige.
  const yellow = (r: number, g: number, b: number) => r > 160 && g > 100 && b < 110 && g > 0.5 * r
  const band = async (b: readonly [number, number], keep = bright) => {
    const lines = await read(textCrop(img, 0, b[0] * H, W, b[1] * H, keep, scale), 'sparse')
    return lines.map((l) => ({ ...l, cx: (l.x0 + l.x1) / 2 / scale, y: l.y0 / scale, left: l.x0 / scale, right: l.x1 / scale }))
  }

  // Gift names give the cards.
  const giftIdx = nameIndex(gifts.map((g) => ({ name: g.name, id: g.id })))
  const byId = new Map(gifts.map((g) => [g.id, g]))
  const cards: ShotCard[] = []
  const titles = await band(SHOT.titles)
  for (const l of titles) {
    const m = matchTitle(l.text, giftIdx, SHOT.giftMin)[0]
    if (!m) continue
    const gift = byId.get(m.ids[0]) ?? null
    if (cards.some((c) => c.gift?.id === gift?.id || Math.abs(c.x - l.cx) < SHOT.cardHalf * W)) continue
    cards.push({ gift, name: l.text.trim(), effect: null, trial: null, level: null, x: l.cx })
  }
  if (!cards.length) return []
  // Snap to the grid: cards every `step` px, centred on the screen (an even number of them straddles
  // the centre, an odd one has a card on it).
  const step = SHOT.cardStep * H
  const slotOf = (x: number, odd: boolean) => Math.round((x - W / 2) / step - (odd ? 0 : 0.5))
  const at = (k: number, odd: boolean) => W / 2 + (k + (odd ? 0 : 0.5)) * step
  const off = (odd: boolean) => cards.reduce((t, c) => t + Math.abs(c.x - at(slotOf(c.x, odd), odd)), 0)
  const odd = off(true) < off(false)
  for (const c of cards) {
    const x = at(slotOf(c.x, odd), odd)
    if (Math.abs(x - c.x) < step * 0.4) c.x = x
  }
  // A slot between found cards with no card: its title is on two lines, or couldn't be matched.
  const slots = cards.map((c) => slotOf(c.x, odd))
  for (let k = Math.min(...slots) + 1; k < Math.max(...slots); k++) {
    if (slots.includes(k)) continue
    const x = at(k, odd)
    const over = titles.filter((l) => l.right > x - SHOT.cardHalf * W && l.left < x + SHOT.cardHalf * W).sort((a, b) => a.y - b.y)
    const text = over.map((l) => l.text.trim()).join(' ')
    const m = text ? matchTitle(text, giftIdx, SHOT.giftMin)[0] : undefined
    const gift = m ? byId.get(m.ids[0]) ?? null : null
    if (gift && cards.some((c) => c.gift?.id === gift.id)) continue
    cards.push({ gift, name: text, effect: null, trial: null, level: null, x })
  }
  cards.sort((a, b) => a.x - b.x)
  const inCard = (c: ShotCard, cx: number) => Math.abs(cx - c.x) < SHOT.cardHalf * W

  // Effects: each card's lines, top to bottom.
  const effects = await band(SHOT.effects)
  // Trial names (and sometimes the Enemy Level Up digits).
  const names = await band(SHOT.names)
  const trialIdx = nameIndex(TRIALS.map((t) => ({ name: t.name, id: t.id })))
  for (const c of cards) {
    let named: string | null = null
    const nameLines = names.filter((x) => inCard(c, x.cx))
    for (const l of nameLines) {
      const t = matchTitle(l.text, trialIdx, SHOT.trialMin)[0]
      if (t && !named) named = t.title
    }
    const nameText = nameLines.map((l) => l.text).join(' ')
    const text = fixEffect(effects.filter((l) => inCard(c, l.cx)).sort((a, b) => a.y - b.y || a.cx - b.cx).map((l) => l.text).join(' '))
    // The trial with this effect (its full text if the panel cut off a number), else the one named.
    const known = trialForEffect(text, { nameText, named, floor: opts.floor ?? null })
    if (known) { c.trial = known.name; c.effect = known.effect }
    else if (text && readable(parseTrial(text))) c.effect = text
    else if (named) { c.trial = named; c.effect = TRIALS.find((t) => t.name === named)?.effect ?? null }
    // Enemy Level Up: its box, yellow digits only; else a "+N" the names band picked up there.
    const box = await read(textCrop(img, c.x + SHOT.level.x0 * W, SHOT.level.y0 * H, c.x + SHOT.level.x1 * W, SHOT.level.y1 * H, yellow, scale), 'line')
    const digits = box.map((l) => l.text).join(' ').match(/\+?\s*([1-3])/)
    const near = names.find((l) => l.cx > c.x + SHOT.level.x0 * W && l.cx < c.x + SHOT.level.x1 * W && /^\+?\s*[1-3]$/.test(l.text.trim()))
    const level = digits?.[1] ?? near?.text.trim().slice(-1)
    c.level = level ? Number(level) : null
  }
  return cards
}
