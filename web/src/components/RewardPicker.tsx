import { useMemo, useState } from 'react'
import { giftOfferValue, type GiftOffer } from '../lib/events'
import { TRIALS, judgeCards, parseTrial, readable, type JudgedCard } from '../lib/trials'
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
    <section className="panel reward-picker">
      <h2>{title}</h2>
      <p className="muted small">{hint}</p>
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
        <p className="small trial-note">
          Each gift comes with its <b>Mounting Trial</b>: pick it on the card (or type it in as the game shows it) and set its Enemy Level Up.
          You take {picks}, and refusing a gift only makes the game pick one of these trials at random, so take the {picks} best cards.
          A trial that makes enemies stronger in clashes costs the most{missingTrials > 0 ? `. ${missingTrials} card${missingTrials > 1 ? 's' : ''} still need${missingTrials > 1 ? '' : 's'} a trial.` : '.'}
          {judged && missingTrials === 0 && order.length >= picks && order.slice(0, picks).every((r) => judged.get(r.id)!.j.net < 0) && (
            <> <b>None of these gifts is worth its trial for your team:</b> the {picks} marked are the least bad, since you have to take {picks}.</>
          )}
        </p>
      )}
      {ranked.length > 0 && (
        <ol className="reward-list">
          {order.map(({ id, gift, offer }, k) => (
            <li key={id} className={k < (trials ? Math.max(1, picks - takenCount) : 1) && ranked.length > 1 ? 'reward best' : 'reward'}>
              <span className="reward-rank">{k + 1}</span>
              <div className="reward-main">
                <GiftLabel gift={gift} icon={28} />
                <p className="small muted">
                  {offer.why.slice(gift.name.length + 2) || offer.why}
                  {KIND_TAG[offer.kind] && <> · <span className="tag">{KIND_TAG[offer.kind]}</span></>}
                </p>
                {trials && <TrialRow pick={trialOf[id] ?? NO_TRIAL} onChange={(patch) => setTrial(id, patch)}
                  floor={trials.floor} floorTrials={floorTrials} otherTrials={otherTrials} judged={judged!.get(id)!.j} />}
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
                {k < Math.max(1, picks - takenCount) && ranked.length > 1 && <span className="reward-pick">Take this</span>}
                {judged && k >= Math.max(1, picks - takenCount) && judged.get(id)!.j.harm && judged.get(id)!.j.net < 0 && <span className="muted small">Not worth its trial</span>}
                <BadPick giftId={id} context={`Reward choice: ranked #${k + 1} of ${ranked.length}`} />
                <button className={k === 0 ? 'btn primary small-btn' : 'btn small-btn'} onClick={() => take(gift)} data-tap-once>Got it</button>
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
function TrialRow({ pick, onChange, floor, floorTrials, otherTrials, judged }: {
  pick: TrialPick; onChange: (p: Partial<TrialPick>) => void; floor: number
  floorTrials: typeof TRIALS; otherTrials: typeof TRIALS; judged: JudgedCard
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
        <p className="trial-why">
          Enemies get {h.parts.slice(0, 4).map((p) => p.text).join(', ')}{h.parts.length > 4 ? '…' : ''}.
          {' '}Worth {judged.value.toFixed(1)}{judged.value !== judged.giftValue ? ` (${judged.giftValue.toFixed(1)} for your team, less as it's easy to find)` : ''}, its trial costs about {h.harm.toFixed(1)}:
          {' '}<b className={judged.net >= 0 ? 'trial-net-good' : 'trial-net-bad'}>{judged.net >= 0 ? '+' : ''}{judged.net.toFixed(1)}</b>.
        </p>
      )}
      {judged.why.slice(1).map((w) => <p key={w} className="trial-why muted">{w}.</p>)}
    </div>
  )
}
