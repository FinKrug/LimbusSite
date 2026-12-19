import { useMemo, useRef, useState } from 'react'
import { giftOfferValue, type GiftOffer } from '../lib/events'
import { readTrialScreen } from '../lib/trialshot'
import { pixelsOf, readLines } from './ocr'
import { TRIALS, beatsRefusing, judgeCards, parseTrial, readable, refuseCost, type JudgedCard } from '../lib/trials'
import { BadPick } from './FeedbackDialog'
import type { RunContext } from '../lib/scoring'
import type { Gift } from '../lib/types'
import { addGift, removeOne } from '../lib/vestiges'
import { GiftLabel } from './bits'
import { GiftSearch } from './OwnedGifts'

interface Props {
  ctx: RunContext
  gifts: Gift[]
  owned: string[]
  onOwnedChange: (owned: string[]) => void
  title: string
  hint: string
  /** Gifts always offered here (a pack's clear rewards), added to start with. */
  preset?: string[]
  /** How many of the offered gifts you get to take (boss rewards on Hard: 2). */
  picks?: number
  /** Hard: each gift comes with a Mounting Trial (lib/trials.ts); the floor, for its trials. */
  trials?: { floor: number } | null
}

/** A card's trial: one from TRIALS, or typed in ('custom'), and its Enemy Level Up. */
type TrialPick = { id: string; text: string; level: number }
type Verdict = { cls: 'take' | 'skip' | 'pending'; label: string; reason: string }
const NO_TRIAL: TrialPick = { id: '', text: '', level: 1 }

const KIND_TAG: Record<GiftOffer['kind'], string | null> = {
  fits: null, fuel: 'Fusion fuel', duplicate: 'Becomes a Vestige', gone: 'Already in a gift you have',
}

/**
 * "Which gift do I take?" for the boss reward gifts after each floor's boss (2 on Hard); the starting
 * gifts are on the Before the run screen (PreRunTab). Add the gifts offered and
 * they're ranked for your team, best first; take one and it goes into Gifts you have. Fights'
 * reward cards give a random gift, so there's nothing to compare there (Finley, 2026-10-27).
 */
export function RewardPicker({ ctx, gifts, owned, onOwnedChange, title, hint, preset = [], picks = 1, trials = null }: Props) {
  const [offered, setOffered] = useState<string[]>(preset)
  const [trialOf, setTrialOf] = useState<Record<string, TrialPick>>({})
  const setTrial = (id: string, patch: Partial<TrialPick>) => setTrialOf((t) => ({ ...t, [id]: { ...(t[id] ?? NO_TRIAL), ...patch } }))
  // A screenshot of the boss reward screen fills in the gifts, trials and Enemy Level Up (lib/trialshot.ts).
  const [reading, setReading] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const readShot = async (file: Blob) => {
    setReading('Reading the screenshot… (the first time takes a few seconds)')
    try {
      const cards = await readTrialScreen(await pixelsOf(file), gifts, readLines, { floor: trials?.floor ?? null })
      const found = cards.filter((c) => c.gift)
      if (!found.length) { setReading('No gift cards found. Use a screenshot of the whole boss reward screen.'); return }
      setOffered(found.map((c) => c.gift!.id))
      setTrialOf(Object.fromEntries(found.map((c) => {
        const known = c.trial ? TRIALS.find((t) => t.name === c.trial) : undefined
        const pick: TrialPick = known ? { id: known.id, text: '', level: c.level ?? 1 }
          : c.effect ? { id: 'custom', text: c.effect, level: c.level ?? 1 } : { ...NO_TRIAL, level: c.level ?? 1 }
        return [c.gift!.id, pick]
      })))
      setTaken(null)
      setTakenCount(0)
      const missed = cards.length - found.length
      const unsure = found.filter((c) => !c.effect || c.level === null).length
      setReading(`Read ${found.length} card${found.length > 1 ? 's' : ''}${missed ? ` (${missed} gift name${missed > 1 ? 's' : ''} couldn't be matched: add ${missed > 1 ? 'them' : 'it'} with the search)` : ''}.`
        + (unsure ? ` Check the trial or Enemy Level Up on ${unsure} of them.` : ' Check them against the game.'))
    } catch (e) {
      setReading(`Couldn't read it: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const effectOf = (id: string): string | null => {
    const t = trialOf[id]
    if (!t?.id) return null
    return t.id === 'custom' ? (t.text.trim() || null) : TRIALS.find((x) => x.id === t.id)?.effect ?? null
  }
  const [taken, setTaken] = useState<{ id: string; added: string } | null>(null)
  const [takenCount, setTakenCount] = useState(0)
  const ranked = useMemo(
    () => offered.map((id) => ({ id, gift: ctx.giftsById.get(id), offer: giftOfferValue(id, ctx) }))
      .filter((x): x is { id: string; gift: Gift; offer: GiftOffer } => !!x.gift && !!x.offer)
      .sort((a, b) => b.offer.value - a.offer.value),
    [offered, ctx],
  )
  // With trials, the order is the gift's worth less its trial's harm.
  const judged = useMemo(() => {
    if (!trials) return null
    const cards = ranked.map((r) => ({ gift: r.gift, effect: effectOf(r.id), level: trialOf[r.id]?.level ?? 1 }))
    return new Map(judgeCards(cards, ctx).map((j, k) => [j.card.gift.id, { j, rank: k }]))
    // effectOf reads trialOf
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trials, ranked, trialOf, ctx])
  const order = judged ? [...ranked].sort((a, b) => judged.get(a.id)!.rank - judged.get(b.id)!.rank) : ranked
  const best = judged ? Math.max(0, ...[...judged.values()].map((x) => x.j.net)) : ranked[0]?.offer.value ?? 0
  const missingTrials = judged ? order.filter((r) => !judged.get(r.id)!.j.harm).length : 0
  const floorTrials = trials ? TRIALS.filter((t) => trials.floor >= t.floors[0] && trials.floor <= t.floors[1]) : []
  const otherTrials = trials ? TRIALS.filter((t) => !floorTrials.includes(t)) : []
  // With trials: a plain Take / Skip per card (Finley, 2026-12-18: make it easier to tell).
  const left = Math.max(1, picks - takenCount)
  const refuse = judged ? refuseCost([...judged.values()].map((x) => x.j)) : null
  const verdictOf = (id: string, k: number): Verdict | null => {
    const j = judged?.get(id)?.j
    if (!j) return null
    if (!j.harm) return { cls: 'pending', label: 'Set its trial', reason: 'Pick its trial below to see if it\'s worth taking.' }
    // Refusing still gives a random trial from the offer (the game's warning, Finley 2026-12-18), so
    // a card is worth taking when it beats that: up to `picks` of them, best first.
    if (refuse === null) return null
    if (beatsRefusing(j, refuse) >= 0) {
      if (k >= left) return { cls: 'skip', label: 'Skip', reason: `Better than refusing, but you only have ${left === 1 ? 'one choice' : `${left} choices`} and the ${left === 1 ? 'one' : left} above ${left === 1 ? 'is' : 'are'} better.` }
      return { cls: 'take', label: 'Take', reason: j.harm.harm <= refuse
        ? `Its trial is milder than the random one you'd get by refusing${j.value >= 1 ? ', and the gift helps your team' : ''}.`
        : 'The gift makes up for a trial that\'s harsher than average.' }
    }
    return { cls: 'skip', label: 'Refuse', reason: j.findable === 'general' && j.value > 0
      ? 'A gift you can find anywhere doesn\'t make up for this trial: a random one from this offer is milder on average.'
      : 'Refusing is better: a random trial from this offer is milder on average, and the gift doesn\'t make up for it.' }
  }
  const names = (rs: typeof order) => rs.map((r) => r.gift.name)
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '')

  const take = (g: Gift) => {
    const next = addGift(owned, g.id, g.tier)
    onOwnedChange(next)
    setTaken({ id: g.id, added: next[next.length - 1] })
    // With more picks left, the rest of the offer stays (re-ranked now that you have this one).
    const n = takenCount + 1
    setTakenCount(n)
    setOffered(n < picks ? offered.filter((x) => x !== g.id) : [])
  }

  return (
    <section className="panel reward-picker" tabIndex={trials ? -1 : undefined}
      onPaste={trials ? (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void readShot(f) } } : undefined}
      onDragOver={trials ? (e) => e.preventDefault() : undefined}
      onDrop={trials ? (e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void readShot(f) } } : undefined}>
      <h2>{title}</h2>
      <p className="muted small">{hint}</p>
      {trials && (
        <div className="trial-shot">
          <button className="btn small-btn" onClick={() => fileRef.current?.click()}>📷 Read a screenshot</button>
          <span className="muted small">of the boss reward screen (or paste it here with Ctrl+V, or drop it on this box). Read in your browser, never uploaded.</span>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void readShot(f); e.target.value = '' }} />
          {reading && <p className="small trial-shot-status" role="status">{reading}</p>}
        </div>
      )}
      <GiftSearch gifts={gifts} owned={new Set(owned)} placeholder="Add a gift you're being offered…"
        onPick={(g) => { if (!offered.includes(g.id)) setOffered([...offered, g.id]); setTaken(null); if (takenCount >= picks) setTakenCount(0) }} />
      {taken && (
        <p className="reward-taken">
          Added {ctx.giftsById.get(taken.id)?.name ?? taken.id} to Gifts you have.{' '}
          {picks > 1 && takenCount < picks && <>Take {picks - takenCount} more. </>}
          <button className="link-btn" onClick={() => {
            onOwnedChange(removeOne(owned, taken.added))
            if (!offered.includes(taken.id)) setOffered([...offered, taken.id])
            setTakenCount(Math.max(0, takenCount - 1))
            setTaken(null)
          }}>Undo</button>
        </p>
      )}
      {trials && ranked.length > 0 && (
        <div className="trial-note">
          {missingTrials > 0 ? (
            <p className="trial-verdict">Set the trial on {missingTrials === ranked.length ? 'each card' : `${missingTrials} more card${missingTrials > 1 ? 's' : ''}`} to see which to take.</p>
          ) : (
            (() => {
              const take = order.filter((r, k) => verdictOf(r.id, k)?.cls === 'take')
              const skip = order.filter((r) => !take.includes(r))
              return take.length ? (
                <p className="trial-verdict">
                  <span className="verdict verdict-take">Take</span> <b>{list(names(take))}</b>
                  {take.length < left && <>, then press <b>Refuse Gift</b> for the {left - take.length === 1 ? 'other choice' : 'rest'}</>}
                  {skip.length > 0 && <>{'  '}<span className="verdict verdict-skip">Skip</span> {list(names(skip))}</>}
                  {take.length < left && <span className="muted small"> A random trial from this offer is milder on average than what's left.</span>}
                </p>
              ) : (
                <p className="trial-verdict">
                  <span className="verdict verdict-skip">Refuse</span> <b>Press Refuse Gift:</b> the {left === 1 ? 'random trial' : `${left} random trials`} you get instead {left === 1 ? 'is' : 'are'} milder on average than these cards.
                </p>
              )
            })()
          )}
          <p className="small muted">
            You get {picks} trials either way: Refuse Gift gives you random ones from this offer instead. So a card is worth taking
            when its gift and its trial beat a random trial{refuse !== null ? ` (about ${refuse.toFixed(1)} on average here)` : ''}; trials that make enemies better at clashing cost the most.
          </p>
        </div>
      )}
      {ranked.length > 0 && (
        <ol className="reward-list">
          {order.map(({ id, gift, offer }, k) => (
            <li key={id} className={`${k < (trials ? left : 1) && ranked.length > 1 ? 'reward best' : 'reward'}${trials && verdictOf(id, k)?.cls === 'skip' ? ' reward-skip' : ''}`}>
              <span className="reward-rank">{k + 1}</span>
              <div className="reward-main">
                <GiftLabel gift={gift} icon={28} />
                {trials && (() => {
                  const v = verdictOf(id, k)
                  return v && <p className="small trial-card-verdict"><span className={`verdict verdict-${v.cls}`}>{v.label}</span> {v.reason}</p>
                })()}
                <p className="small muted">
                  {offer.why.slice(gift.name.length + 2) || offer.why}
                  {KIND_TAG[offer.kind] && <> · <span className="tag">{KIND_TAG[offer.kind]}</span></>}
                </p>
                {trials && <TrialRow pick={trialOf[id] ?? NO_TRIAL} onChange={(patch) => setTrial(id, patch)}
                  floor={trials.floor} floorTrials={floorTrials} otherTrials={otherTrials} judged={judged!.get(id)!.j} refuse={refuse} />}
              </div>
              {(() => {
                const v = judged ? Math.max(0, judged.get(id)!.j.net) : offer.value
                return (
                  <span className="reward-bar" aria-label={`${Math.round(best ? (v / best) * 100 : 0)} of 100`}>
                    <span style={{ width: `${best ? Math.max(4, (v / best) * 100) : 0}%` }} />
                  </span>
                )
              })()}
              <span className="reward-actions">
                {!trials && k < Math.max(1, picks - takenCount) && ranked.length > 1 && <span className="reward-pick">Take this</span>}
                <BadPick giftId={id} context={`Reward choice: ranked #${k + 1} of ${ranked.length}`} />
                <button className={(trials ? verdictOf(id, k)?.cls === 'take' : k === 0) ? 'btn primary small-btn' : 'btn small-btn'} onClick={() => take(gift)} data-tap-once>Got it</button>
                <button className="icon-btn" aria-label={`Remove ${gift.name}`} onClick={() => setOffered(offered.filter((x) => x !== id))}>×</button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {ranked.length > 0 && (
        <button className="link-btn" onClick={() => setOffered([])}>Clear the offer</button>
      )}
    </section>
  )
}

/** A card's trial: pick it (this floor's first), or type it in; its Enemy Level Up; and what it costs. */
function TrialRow({ pick, onChange, floor, floorTrials, otherTrials, judged, refuse }: {
  pick: TrialPick; onChange: (p: Partial<TrialPick>) => void; floor: number
  floorTrials: typeof TRIALS; otherTrials: typeof TRIALS; judged: JudgedCard; refuse: number | null
}) {
  const typed = pick.id === 'custom'
  const unreadable = typed && pick.text.trim() !== '' && !readable(parseTrial(pick.text))
  const h = judged.harm
  return (
    <div className="trial-row small">
      <label>
        <span>Trial</span>
        <select value={pick.id} onChange={(e) => onChange({ id: e.target.value })} aria-label="Its Mounting Trial">
          <option value="">Pick its trial…</option>
          {floorTrials.length > 0 && (
            <optgroup label={`Floor ${floor}`}>
              {floorTrials.map((t) => <option key={t.id} value={t.id}>{t.name}: {t.effect}</option>)}
            </optgroup>
          )}
          <optgroup label="Other floors">
            {otherTrials.map((t) => <option key={t.id} value={t.id}>{t.name}: {t.effect}</option>)}
          </optgroup>
          <option value="custom">Not listed: type it in…</option>
        </select>
      </label>
      <label>
        <span>Enemy Level Up</span>
        <select value={pick.level} onChange={(e) => onChange({ level: Number(e.target.value) })} aria-label="Enemy Level Up">
          {[1, 2, 3].map((n) => <option key={n} value={n}>+{n}</option>)}
        </select>
      </label>
      {typed && (
        <input type="text" value={pick.text} placeholder="e.g. Offense Level +2, Max HP +10%" aria-label="The trial's effect, as the game shows it"
          onChange={(e) => onChange({ text: e.target.value })} className="trial-text" />
      )}
      {unreadable && <p className="trial-why">Couldn't read that: write it as the game does, like "Offense Level +1, Max HP +5%".</p>}
      {h && (
        <details className="trial-why">
          <summary>Why? <span className="muted">Enemies get {h.parts.slice(0, 3).map((p) => p.text).join(', ')}{h.parts.length > 3 ? '…' : ''}</span></summary>
          <p>
            The gift is worth {judged.value.toFixed(1)}{judged.value !== judged.giftValue ? ` (${judged.giftValue.toFixed(1)} for your team, less as it's easy to find)` : ''};
            {' '}its trial costs about {h.harm.toFixed(1)}, so{' '}
            <b className={judged.net >= 0 ? 'trial-net-good' : 'trial-net-bad'}>{judged.net >= 0 ? '+' : ''}{judged.net.toFixed(1)}</b> overall.
            {refuse !== null && <> Refusing instead gets a random trial from this offer, about {refuse.toFixed(1)} on average, so taking it is{' '}
              <b className={beatsRefusing(judged, refuse) >= 0 ? 'trial-net-good' : 'trial-net-bad'}>{beatsRefusing(judged, refuse) >= 0 ? '+' : ''}{beatsRefusing(judged, refuse).toFixed(1)}</b> against refusing.</>}
            {' '}Enemies get {h.parts.map((p) => p.text).join(', ')}.
          </p>
          {judged.why.slice(1).map((w) => <p key={w} className="muted">{w}.</p>)}
        </details>
      )}
    </div>
  )
}
