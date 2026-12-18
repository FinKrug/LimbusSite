import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Ego } from '../lib/ego'
import { readEgoAtlas, readEgoScreenshot, type EgoAtlasMeta, type EgoMatch, type EgoRef } from '../lib/egoscreenshot'
import { shortName } from '../lib/format'
import { identityArt } from '../lib/images'
import {
  readIdentityAtlas, readIdentityScreenshot, type CardMatch, type IdentityAtlasMeta, type IdentityRef,
} from '../lib/idscreenshot'
import { readNames, type Recognize } from '../lib/idocr'
import { iconRefs, type IconRefs, type SinnerIcons } from '../lib/sinnericon'
import type { Pixels } from '../lib/screenshot'
import type { Identity } from '../lib/types'

/** One card found in a screenshot: where it is (for the thumbnail) and its best matches. */
interface Found {
  /** Source rectangle for the thumbnail. */
  crop: { x: number; y: number; w: number; h: number }
  /** Source rectangle for the big view (all of the card that shows); the thumbnail's if not given. */
  zoom?: { x: number; y: number; w: number; h: number }
  candidates: { id: string; score: number }[]
  confidence: 'sure' | 'check' | 'unsure'
  /** Identities: read from the art, part of the art, or the name. */
  via?: 'art' | 'partial' | 'name'
}

interface Shot {
  key: number
  name: string
  status: 'reading' | 'done' | 'error'
  /** What it's doing while reading ("Reading names…"). */
  progress?: string
  error?: string
  matches: Found[]
  /** A small picture of each card, for checking the match. */
  crops: string[]
  /** The screenshot, kept to show a card big when you click it. */
  canvas?: HTMLCanvasElement
}

/** Each card's pick: an identity id, or null to leave it out. Keyed by `${shot}:${card}`. */
type Picks = Record<string, string | null>

/** Decode an atlas picture (a data URI) to pixels. */
function atlasPixels(src: string): Promise<Pixels> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d')!
      g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height)
      resolve({ data: d.data, width: d.width, height: d.height })
    }
    img.onerror = () => reject(new Error('Could not load the reference pictures'))
    img.src = src
  })
}

let idRefs: Promise<IdentityRef[]> | null = null
let sinnerIcons: Promise<IconRefs[]> | null = null
let egoRefs: Promise<EgoRef[]> | null = null

/** The identity card-art references (scraper/identity_art.py), loaded the first time a screenshot comes in. */
function loadIdentityRefs(): Promise<IdentityRef[]> {
  idRefs ??= Promise.all([import('../data/identity_art.png?inline'), import('../data/identity_art.json')])
    .then(async ([png, meta]) => readIdentityAtlas(await atlasPixels(png.default), meta.default as IdentityAtlasMeta))
  idRefs.catch(() => { idRefs = null })
  return idRefs
}

/** The sinner icons in the cards' corners (lib/sinnericon.ts). */
function loadSinnerIcons(): Promise<IconRefs[]> {
  sinnerIcons ??= import('../data/sinner_icons.json').then((m) => iconRefs(m.default as SinnerIcons))
  sinnerIcons.catch(() => { sinnerIcons = null })
  return sinnerIcons
}

/** The E.G.O art references (scraper/ego_art.py). */
function loadEgoRefs(): Promise<EgoRef[]> {
  egoRefs ??= Promise.all([import('../data/ego_art.png?inline'), import('../data/ego_art.json')])
    .then(async ([png, meta]) => readEgoAtlas(await atlasPixels(png.default), meta.default as EgoAtlasMeta))
  egoRefs.catch(() => { egoRefs = null })
  return egoRefs
}

let ocr: Promise<Recognize> | null = null

/**
 * The text reader for identity names (lib/idocr.ts): tesseract.js, with its engine and English
 * data served from /ocr/ (copied there by scripts/copy-ocr.mjs). Loaded the first time a
 * screenshot has a card that needs its name read; the browser keeps the language data after that.
 */
function loadOcr(): Promise<Recognize> {
  ocr ??= (async () => {
    const { createWorker, PSM } = await import('tesseract.js')
    // From the site's root, not the page's folder (a gift page is /gifts/<id>/).
    const base = new URL(`${import.meta.env.BASE_URL}ocr/`, document.baseURI).href
    const worker = await createWorker('eng', 1, {
      workerPath: `${base}worker.min.js`, corePath: base, langPath: base.replace(/\/$/, ''), gzip: true,
    })
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    return async (crop: Pixels) => {
      const c = document.createElement('canvas')
      c.width = crop.width
      c.height = crop.height
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(crop.data), crop.width, crop.height), 0, 0)
      return (await worker.recognize(c)).data.text
    }
  })()
  ocr.catch(() => { ocr = null })
  return ocr
}

/** The part of a card to show next to its match: the art, or the name if that's what was read. */
function cropFor(m: CardMatch): Found['crop'] {
  const [s0, s1] = m.seen
  if (m.via === 'name') {
    const y = Math.max(s0, m.frame.y + 0.5 * m.frame.h), y1 = Math.min(s1, m.frame.y + m.frame.h)
    return { x: m.box.x, y, w: m.box.w, h: Math.max(1, y1 - y) }
  }
  const y = Math.max(s0, m.box.y + 0.05 * m.box.h), y1 = Math.min(s1, y + 0.45 * m.box.h)
  return { x: m.box.x, y, w: m.box.w, h: Math.max(1, y1 - y) }
}

/** All of the card that shows, with a little around it. */
function zoomFor(m: CardMatch): Found['crop'] {
  const pad = 0.05 * m.box.w
  const y = Math.max(m.seen[0], m.frame.y - pad), y1 = Math.min(m.seen[1], m.frame.y + m.frame.h + pad)
  return { x: m.box.x - pad, y, w: m.box.w + 2 * pad, h: Math.max(1, y1 - y) }
}

async function readIdentities(pixels: Pixels, identities: Identity[], progress: (text: string) => void): Promise<Found[]> {
  const [refs, icons] = await Promise.all([loadIdentityRefs(), loadSinnerIcons()])
  const sinnerOf = new Map(identities.map((i) => [i.id, i.sinner as string]))
  const rarityOf = new Map(identities.flatMap((i) => (i.rarity == null ? [] : [[i.id, i.rarity] as const])))
  let matches = readIdentityScreenshot(pixels, refs, { refs: icons, sinnerOf, rarityOf })
  // Cards whose art doesn't settle it but whose name shows (cut off by the top bar, say): read the name.
  if (matches.some((m) => m.nameShows)) {
    progress(ocr ? 'Reading names…' : 'Reading names… (the first time, this loads the text reader: about 7 MB)')
    try {
      matches = await readNames(pixels, matches, identities, await loadOcr())
    } catch {
      // No text reader (offline, or the downloaded copy of the site): the art's answers stand.
    }
  }
  return matches.filter((m) => m.candidates.length).map((m: CardMatch) => ({
    crop: cropFor(m), zoom: zoomFor(m), candidates: m.candidates, confidence: m.confidence, via: m.via,
  }))
}

async function readEgos(pixels: Pixels): Promise<Found[]> {
  const refs = await loadEgoRefs()
  return readEgoScreenshot(pixels, refs).map((m: EgoMatch) => ({
    crop: { x: m.card.x - 0.75 * m.card.r, y: m.card.y - 0.9 * m.card.r, w: 1.5 * m.card.r, h: 2 * m.card.r },
    candidates: m.candidates, confidence: m.confidence,
  }))
}

const nextFrame = () => new Promise((r) => setTimeout(r, 0))

async function readImage(file: Blob): Promise<{ pixels: Pixels; canvas: HTMLCanvasElement }> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(bitmap, 0, 0)
  bitmap.close()
  const d = g.getImageData(0, 0, canvas.width, canvas.height)
  return { pixels: { data: d.data, width: d.width, height: d.height }, canvas }
}

/** The part of the card that was compared (or its name), fitted into 48 x 64. */
function cropOf(canvas: HTMLCanvasElement, m: Found): string {
  const { x, y, w, h } = m.crop
  const c = document.createElement('canvas')
  c.width = 48
  c.height = 64
  const g = c.getContext('2d')!
  const k = Math.min(48 / w, 64 / h)
  const dw = w * k, dh = h * k
  g.drawImage(canvas, x, y, w, h, (48 - dw) / 2, (64 - dh) / 2, dw, dh)
  return c.toDataURL('image/png')
}

/** Identities on My identities and in setup. */
export function IdentityImport({ identities, owned, onAdd, startOpen }: {
  identities: Identity[]; owned: ReadonlySet<string>; onAdd: (ids: string[]) => void; startOpen?: boolean
}) {
  const byId = useMemo(() => new Map(identities.map((i) => [i.id, i])), [identities])
  const allIds = useMemo(() => identities.map((i) => i.id), [identities])
  const read = useCallback((pixels: Pixels, progress: (text: string) => void) => readIdentities(pixels, identities, progress), [identities])
  return (
    <ScreenshotImport owned={owned} onAdd={onAdd} startOpen={startOpen} read={read}
      noun={['identity', 'identities']} pitch="screenshot your identity list in the game"
      steps={<>
        <li>In the game, open <b>Sinners › Identities</b> (or a team's identity list), pick <b>ALL</b> on the left, and tick <b>Obtained</b> at the top right.</li>
        <li>Take a screenshot, scroll down, and take another until you reach the end. Overlapping is fine, and so are cards cut off at the top or bottom: they're read from what shows, or from their name.</li>
      </>}
      notFound="No identity cards found. Use the Sinners › Identities screen or a team's identity list, with the cards filling most of the screenshot."
      label={(id) => { const i = byId.get(id); return i ? <>{shortName(i)} <span className="muted">{i.sinner}</span></> : null }}
      optionLabel={(id) => byId.get(id)?.name ?? id} allIds={allIds}
      art={(id) => { const i = byId.get(id); return i ? <img className="idzoom-art" src={identityArt(i, 360)} alt="" referrerPolicy="no-referrer" /> : null }} />
  )
}

/** E.G.O on My identities & E.G.O › E.G.O and in setup. */
export function EgoImport({ egos, owned, onAdd, startOpen }: {
  egos: Ego[]; owned: ReadonlySet<string>; onAdd: (ids: string[]) => void; startOpen?: boolean
}) {
  const byId = useMemo(() => new Map(egos.map((e) => [e.id, e])), [egos])
  const allIds = useMemo(() => egos.map((e) => e.id), [egos])
  return (
    <ScreenshotImport owned={owned} onAdd={onAdd} startOpen={startOpen} read={readEgos} allIds={allIds}
      noun={['E.G.O', 'E.G.O']} pitch="screenshot your E.G.O list in the game"
      steps={<>
        <li>In the game, open <b>Sinners › E.G.O</b>, pick <b>ALL</b> on the left, and tick <b>Obtained</b> at the top right.</li>
        <li>Take a screenshot, scroll down, and take another until you reach the end. Overlapping is fine.</li>
      </>}
      notFound="No E.G.O found. Use the Sinners › E.G.O screen and keep whole E.G.O (ring and name plate) in the screenshot."
      label={(id) => { const e = byId.get(id); return e ? <>{e.name} <span className="muted">{e.sinner} · {e.grade}</span></> : null }}
      optionLabel={(id) => { const e = byId.get(id); return e ? `${e.name} (${e.sinner}, ${e.grade})` : id }} />
  )
}

/**
 * "Import from screenshots": screenshots of the game's identity or E.G.O list fill in what you own.
 * Only adds; nothing is unmarked. Read in the browser, never uploaded.
 */
function ScreenshotImport({ owned, onAdd, startOpen = false, read, noun, pitch, steps, notFound, label, optionLabel, allIds, art }: {
  /** What you own now (starting ones included). */
  owned: ReadonlySet<string>
  onAdd: (ids: string[]) => void
  startOpen?: boolean
  read: (pixels: Pixels, progress: (text: string) => void) => Promise<Found[]>
  /** ['identity', 'identities'] */
  noun: [string, string]
  pitch: string
  steps: ReactNode
  notFound: string
  label: (id: string) => ReactNode
  optionLabel: (id: string) => string
  /** Everything that can be picked, for when none of the guesses is right. */
  allIds?: string[]
  /** The picked one's art, to compare with the screenshot in the big view. */
  art?: (id: string) => ReactNode
}) {
  const plural = (n: number) => (n === 1 ? noun[0] : noun[1])
  const [open, setOpen] = useState(startOpen)
  const [shots, setShots] = useState<Shot[]>([])
  const [picks, setPicks] = useState<Picks>({})
  const [done, setDone] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const keyRef = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const [zoom, setZoom] = useState<string | null>(null)

  const addFiles = useCallback(async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (!images.length) return
    setOpen(true)
    setDone(null)
    for (const file of images) {
      const key = ++keyRef.current
      setShots((s) => [...s, { key, name: file.name || 'Pasted screenshot', status: 'reading', matches: [], crops: [] }])
      try {
        const { pixels, canvas } = await readImage(file)
        await nextFrame()
        const matches = await read(pixels, (progress) => setShots((s) => s.map((x) => (x.key === key ? { ...x, progress } : x))))
        const crops = matches.map((m) => cropOf(canvas, m))
        setShots((s) => s.map((x) => (x.key === key ? { ...x, status: 'done', matches, crops, canvas } : x)))
        setPicks((p) => {
          const out = { ...p }
          matches.forEach((m, i) => { out[`${key}:${i}`] = m.confidence === 'unsure' ? null : m.candidates[0].id })
          return out
        })
      } catch (e) {
        setShots((s) => s.map((x) => (x.key === key ? { ...x, status: 'error', error: e instanceof Error ? e.message : String(e) } : x)))
      }
    }
  }, [read])

  // Paste a screenshot anywhere on the screen (Ctrl+V).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) { e.preventDefault(); void addFiles(files) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addFiles])

  const picked = [...new Set(shots.filter((s) => s.status === 'done')
    .flatMap((s) => s.matches.map((_, i) => picks[`${s.key}:${i}`]).filter((id): id is string => !!id)))]
  const newOnes = picked.filter((id) => !owned.has(id))
  const cards = shots.reduce((n, s) => n + s.matches.length, 0)

  // Which cards need a look: only "check" ones that would add something new. A card whose best
  // match is already marked, or is a sure match on another card (the same card in two overlapping
  // screenshots), needs nothing from you; nor does one too cut off to tell that's one of those.
  const sureIds = new Set(shots.flatMap((s) => s.matches.filter((m) => m.confidence === 'sure').map((m) => m.candidates[0].id)))
  const groups = { check: [] as [Shot, number][], found: [] as [Shot, number][], unsure: [] as [Shot, number][] }
  for (const s of shots) {
    s.matches.forEach((m, i) => {
      const top = m.candidates[0].id
      const settled = owned.has(top) || (m.confidence !== 'sure' && sureIds.has(top))
      if (m.confidence === 'sure' || (m.confidence === 'check' && settled)) groups.found.push([s, i])
      else if (m.confidence === 'check') groups.check.push([s, i])
      else if (!settled) groups.unsure.push([s, i])
    })
  }
  const foundIds = [...new Set(groups.found.map(([s, i]) => picks[`${s.key}:${i}`]).filter((id): id is string => !!id))]
  const foundNew = foundIds.filter((id) => !owned.has(id))

  const card = ([s, i]: [Shot, number]) => {
    const m = s.matches[i]
    const key = `${s.key}:${i}`
    const pick = picks[key] ?? null
    const name = pick ? label(pick) : null
    return (
      <li key={key} className={`idimport-card import-${m.confidence}${pick ? '' : ' import-off'}`}>
        <button className="idimport-thumb" onClick={() => setZoom(key)} title="See it bigger" aria-label="See this card bigger">
          <img src={s.crops[i]} alt="" width={48} height={64} className="import-crop" />
        </button>
        <div className="import-body">
          <div className="import-top">
            {name ? <span className="idimport-name">{name}</span> : <span className="muted">Left out</span>}
            {m.confidence === 'check' && <span className="pill pill-check">Check this</span>}
            {m.via === 'name' && <span className="tag" title="Most of this card was hidden, so it was read from the name on it">Read from its name</span>}
            {m.via === 'partial' && <span className="tag" title="Part of this card was cut off; it was matched on what shows">Part of the card</span>}
            {pick && owned.has(pick) && <span className="muted small">Already marked</span>}
          </div>
          {pickFor(s, i)}
        </div>
      </li>
    )
  }

  /** Which one a card is: the guesses, leaving it out, or anything else. */
  const pickFor = (s: Shot, i: number) => {
    const m = s.matches[i]
    const key = `${s.key}:${i}`
    const pick = picks[key] ?? null
    const guessed = new Set(m.candidates.map((c) => c.id))
    return (
      <select value={pick ?? ''} aria-label={`Which ${noun[0]} is this?`}
        onChange={(e) => setPicks((p) => ({ ...p, [key]: e.target.value || null }))}>
        {m.candidates.map((c) => (
          <option key={c.id} value={c.id}>{optionLabel(c.id)} ({Math.round(c.score * 100)}%)</option>
        ))}
        <option value="">Not one I own / leave it out</option>
        {allIds && (
          <optgroup label="None of these? Every one:">
            {allIds.filter((id) => !guessed.has(id)).map((id) => <option key={id} value={id}>{optionLabel(id)}</option>)}
          </optgroup>
        )}
      </select>
    )
  }

  // The card shown big, and the ones before and after it in the lists.
  const order = [...groups.check, ...groups.found, ...groups.unsure]
  const at = zoom ? order.findIndex(([s, i]) => `${s.key}:${i}` === zoom) : -1


  const apply = () => {
    onAdd(newOnes)
    setDone(`Marked ${newOnes.length} ${plural(newOnes.length)} as owned.`)
    setShots([])
    setPicks({})
  }

  if (!open) {
    return (
      <div className="idimport-closed">
        <button className="btn" onClick={() => setOpen(true)}>📷 Import from screenshots</button>
        <span className="muted small">Faster than tapping: {pitch}.</span>
        {done && <span className="import-done small">{done}</span>}
      </div>
    )
  }

  return (
    <section className="idimport">
      <header className="idimport-head">
        <h3>Import from screenshots</h3>
        <button className="link-btn" onClick={() => { setOpen(false); setShots([]); setPicks({}) }}>Close</button>
      </header>
      <ol className="idimport-steps">
        {steps}
        <li>Drop them here (or paste with Ctrl+V). They're read here in your browser and never uploaded.</li>
      </ol>
      <div className={`import-drop${dragging ? ' on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void addFiles([...e.dataTransfer.files]) }}>
        <p>Drop screenshots here, paste one (Ctrl+V), or</p>
        <button className="btn" onClick={() => fileRef.current?.click()}>Choose screenshots</button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden
          onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
      </div>
      {done && <p className="import-done">{done}</p>}

      {shots.map((s, si) => (
        <div key={s.key} className="idimport-shot">
          <div className="idimport-shot-head">
            <b>Screenshot {si + 1}</b> <span className="muted small">{s.name}</span>
            {s.status === 'done' && s.matches.length > 0 && <span className="muted small">· {s.matches.length} {s.matches.length === 1 ? 'card' : 'cards'}</span>}
            <button className="link-btn" onClick={() => setShots((x) => x.filter((y) => y.key !== s.key))}>Remove</button>
          </div>
          {s.status === 'reading' && <p className="muted small">{s.progress ?? 'Reading…'}</p>}
          {s.status === 'error' && <p className="reason reason-bad small">Couldn't read this image: {s.error}</p>}
          {s.status === 'done' && s.matches.length === 0 && (
            <p className="reason reason-bad small">{notFound}</p>
          )}
        </div>
      ))}

      {groups.check.length > 0 && (
        <div className="idimport-group">
          <h4>Check {groups.check.length === 1 ? 'this one' : `these ${groups.check.length}`}</h4>
          <p className="muted small">Each looks a lot like another {noun[0]}: compare it with the picture, and change it if it's wrong.</p>
          <ol className="idimport-cards">{groups.check.map(card)}</ol>
        </div>
      )}
      {groups.found.length > 0 && (
        <details className="idimport-group">
          <summary>
            <b>Found for sure: {foundNew.length} new</b>
            {foundIds.length > foundNew.length && <span className="muted"> · {foundIds.length - foundNew.length} already marked</span>}
            <span className="muted small"> (show)</span>
          </summary>
          <ol className="idimport-cards">{groups.found.map(card)}</ol>
        </details>
      )}
      {groups.unsure.length > 0 && (
        <details className="idimport-group">
          <summary>
            <b>Left out: {groups.unsure.length} {groups.unsure.length === 1 ? 'card' : 'cards'} too cut off to tell</b>
            <span className="muted small"> (show, to pick one yourself; they're usually whole in your next screenshot)</span>
          </summary>
          <ol className="idimport-cards">{groups.unsure.map(card)}</ol>
        </details>
      )}

      {cards > 0 && (
        <div className="idimport-apply">
          <p>
            <b>{picked.length}</b> {plural(picked.length)} found
            {picked.length > newOnes.length ? `, ${picked.length - newOnes.length} already marked` : ''}.
            {groups.check.length > 0 && <span className="muted small"> Look over the {groups.check.length} to check first.</span>}
          </p>
          <button className="btn primary" disabled={!newOnes.length} onClick={apply}>
            Mark {newOnes.length} as owned
          </button>
        </div>
      )}
      {at >= 0 && (
        <CardZoom shot={order[at][0]} index={order[at][1]} canvas={order[at][0].canvas}
          name={picks[zoom!] ? label(picks[zoom!]!) : null} art={picks[zoom!] && art ? art(picks[zoom!]!) : null}
          pick={pickFor(order[at][0], order[at][1])} position={`${at + 1} of ${order.length}`}
          onPrev={at > 0 ? () => setZoom(`${order[at - 1][0].key}:${order[at - 1][1]}`) : undefined}
          onNext={at < order.length - 1 ? () => setZoom(`${order[at + 1][0].key}:${order[at + 1][1]}`) : undefined}
          onClose={() => setZoom(null)} />
      )}
    </section>
  )
}

/** One card big: the screenshot's view of it beside the picked one's art, and the pick. */
function CardZoom({ shot, index, canvas, name, art, pick, position, onPrev, onNext, onClose }: {
  shot: Shot; index: number; canvas?: HTMLCanvasElement; name: ReactNode; art: ReactNode; pick: ReactNode; position: string
  onPrev?: () => void; onNext?: () => void; onClose: () => void
}) {
  const m = shot.matches[index]
  const src = useMemo(() => {
    if (!canvas) return shot.crops[index]
    const { x, y, w, h } = m.zoom ?? m.crop
    // Up to 3x bigger, about 520 px tall at most.
    const k = Math.max(1, Math.min(3, 520 / h))
    const c = document.createElement('canvas')
    c.width = Math.round(w * k)
    c.height = Math.round(h * k)
    const g = c.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(canvas, x, y, w, h, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  }, [canvas, m, shot.crops, index])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft' && onPrev && !(e.target instanceof HTMLSelectElement)) onPrev()
      else if (e.key === 'ArrowRight' && onNext && !(e.target instanceof HTMLSelectElement)) onNext()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, onPrev, onNext])
  // On the page itself: inside the import panel, its fixed position would be the panel's.
  return createPortal(
    <div className="picker-backdrop" onClick={onClose}>
      <div className="picker dialog dialog-wide idzoom" role="dialog" aria-modal="true" aria-label="The card, bigger" onClick={(e) => e.stopPropagation()}>
        <header className="picker-head">
          <h2>{name ?? 'Left out'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="picker-scroll dialog-body idzoom-body">
          <div className="idzoom-pics">
            <figure>
              <img className="idzoom-shot" src={src} alt="The card in your screenshot" />
              <figcaption className="muted small">In your screenshot</figcaption>
            </figure>
            {art && (
              <figure>
                {art}
                <figcaption className="muted small">The one picked</figcaption>
              </figure>
            )}
          </div>
          {pick}
          <div className="idzoom-nav">
            <button className="btn" onClick={onPrev} disabled={!onPrev}>← Previous</button>
            <span className="muted small">{position}</span>
            <button className="btn" onClick={onNext} disabled={!onNext}>Next →</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
