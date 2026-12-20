import { useEffect, useMemo } from 'react'
import type { RareFind } from '../lib/rare'
import type { Gift } from '../lib/types'
import { GiftIcon } from './GiftIcon'

/** How long the shower lasts (ms); the banner stays a little longer. Confetti lasts longer. */
const SHOWER_MS = 4200
const BANNER_MS = 6000
const PIECES = 46
const CONFETTI = { shower: 5200, banner: 8000, pieces: 110 }
const CONFETTI_COLOURS = ['#e3a93c', '#f6cf5a', '#d9534f', '#5bc0de', '#7bd389', '#b38cf0', '#f2f2f2']

/** What a celebration shows: coins or stars for a rare find, confetti for a cleared run. */
export interface Party {
  style: 'coins' | 'stars' | 'confetti'
  kicker: string
  title: string
  sub: string
  gift?: Gift
  /** Seeds the scatter, so re-renders don't reshuffle the pieces. */
  seed: string
}

export function partyOf(find: RareFind): Party {
  return { style: find.style, kicker: find.style === 'coins' ? 'Jackpot!' : 'Rare find!', title: find.gift.name, sub: find.why, gift: find.gift, seed: find.gift.id }
}

/** mulberry32, seeded from a string: numbers in [0, 1). */
function seeded(text: string): () => number {
  let a = [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761), 1779033703) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A rare find (lib/rare.ts): coins (Wealth) or stars rain down for a few seconds over the page, with
 * a banner naming the gift. A cleared run (Finley, 2026-12-20: "there should be confetti or something
 * for someone completing a run"): confetti. Clicks go through the shower; the banner closes on a
 * click or by itself. With "reduce motion" set in the system, only the banner shows.
 */
export function Celebration({ party, onDone }: { party: Party; onDone: () => void }) {
  const confetti = party.style === 'confetti'
  useEffect(() => {
    const t = window.setTimeout(onDone, confetti ? CONFETTI.banner : BANNER_MS)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone() }
    window.addEventListener('keydown', esc)
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', esc) }
  }, [party, onDone, confetti])
  // Scattered by a little seeded generator, so the same find always rains the same way and
  // re-renders don't reshuffle the pieces.
  const pieces = useMemo(() => {
    const rnd = seeded(party.seed)
    const shower = confetti ? CONFETTI.shower : SHOWER_MS
    return Array.from({ length: confetti ? CONFETTI.pieces : PIECES }, (_, i) => ({
      key: i,
      left: rnd() * 100,
      delay: rnd() * (shower - 1800),
      fall: (confetti ? 2200 : 1600) + rnd() * 1400,
      size: confetti ? 8 + rnd() * 8 : 16 + rnd() * 18,
      spin: confetti ? 350 + rnd() * 600 : 500 + rnd() * 700,
      drift: (rnd() - 0.5) * (confetti ? 160 : 80),
      colour: CONFETTI_COLOURS[Math.floor(rnd() * CONFETTI_COLOURS.length)],
    }))
  }, [party.seed, confetti])
  return (
    <div className={`celebrate celebrate-${party.style}`} aria-live="polite">
      <div className="celebrate-rain" aria-hidden="true">
        {pieces.map((p) => (
          <span key={p.key} className="celebrate-piece" style={{
            left: `${p.left}%`, width: p.size, height: p.size, animationDelay: `${p.delay}ms`, animationDuration: `${p.fall}ms`,
            ['--drift' as string]: `${p.drift}px`, ['--c' as string]: p.colour,
          }}>
            <span className="celebrate-face" style={{ animationDuration: `${p.spin}ms` }}>{party.style === 'stars' ? '✦' : ''}</span>
          </span>
        ))}
      </div>
      <button className="celebrate-banner" onClick={onDone} title="Close">
        {party.gift ? <GiftIcon gift={party.gift} size={44} /> : <span className="celebrate-trophy" aria-hidden="true">🏆</span>}
        <span>
          <span className="celebrate-kicker">{party.kicker}</span>
          <b>{party.title}</b>
          <small>{party.sub}</small>
        </span>
      </button>
    </div>
  )
}
