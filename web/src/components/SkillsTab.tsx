import { useMemo, useState } from 'react'
import type { ArtVariant } from '../lib/images'
import { SWAPS, SWAP_WEIGHTS, floorsWeight, multiTarget, planBackupSwaps, planSwaps, teamSins, type SwapAdvice, type SwapKind, type SwapState } from '../lib/skillswap'
import { usePersistentState } from '../lib/storage'
import type { BattleProfile, Ego, EgoLoadout } from '../lib/ego'
import type { RunSettings } from '../lib/scoring'
import { priceScale } from '../lib/shopprices'
import type { Gift, Identity, Sin } from '../lib/types'
import { Portrait } from './Portrait'
import { HowItWorks, KeywordChip, SinDot } from './bits'

interface Props {
  team: Identity[]
  /** Your backups (#8 on): planned when you switch the tab to them. */
  backups?: Identity[]
  swaps: SwapState
  /** `via`: how it was bought (the shop's random Sinner, or ID Skill Search), for its price. */
  onSwapsChange: (s: SwapState, via?: 'random' | 'search') => void
  /** At a Super Shop: ID Skill Search lets you pick the Sinner (90 / 150 / 240). */
  superShop?: boolean
  /** Swaps this shop still allows: 1 at a regular shop, 2 rolled + 1 Skill Search at a Super Shop. */
  swapsLeft?: { random: number; search: number; total: number; max: number }
  owned: Gift[]
  art: ArtVariant
  egos: Ego[]
  loadout: EgoLoadout
  run: RunSettings
  battle: BattleProfile
  onOpenTeam: () => void
  /** Sinners this shop's Skill Replacement wasn't for ("sinner:<identity id>"), and marking one (Finley, 2026-12-18). */
  notOffered?: Set<string>
  onNotOffered?: (identityId: string, on: boolean) => void
}

const SIN_ORDER: Sin[] = ['wrath', 'lust', 'sloth', 'gluttony', 'gloom', 'pride', 'envy']
const gainText = (g: number) => `${g >= 0 ? '+' : ''}${(g * 100).toFixed(1)}%`
const LABEL: Record<SwapKind, string> = { '1to2': 'S1 → S2', '2to3': 'S2 → S3', '1to3': 'S1 → S3' }

/**
 * Skill Replacement planner: for each deployed identity, which swap to buy when a
 * shop offers that sinner, and a record of the swaps you've made this run.
 */
const DEF_KIND = { guard: 'Guard', evade: 'Evade', counter: 'Counter' } as const

export function SkillsTab({ team, backups = [], swaps, onSwapsChange, owned, art, egos, loadout, run, battle, onOpenTeam, superShop = false, swapsLeft, notOffered, onNotOffered }: Props) {
  // Deployed units first; once they're done, switch to the backups (remembered across tabs).
  const [view, setView] = usePersistentState<'deployed' | 'backups'>('limbussite.skillsview.v1', 'deployed')
  const showBackups = view === 'backups' && backups.length > 0
  // Inflation (an adversity) multiplies every shop price from the floor after it's chosen.
  const scale = priceScale(run)
  const plans = useMemo(() => showBackups
    ? planBackupSwaps(team, backups, swaps, owned, { egos, loadout, run })
    : planSwaps(team, swaps, owned, { egos, loadout, run }), [showBackups, team, backups, swaps, owned, egos, loadout, run])
  const { floorsLeft } = floorsWeight(run)
  const { ego, sim } = battle
  const lean = ego.lean >= 0.55 ? 'high' : ego.lean < 0.35 ? 'low' : 'medium'
  const sins = useMemo(() => teamSins(team, swaps), [team, swaps])
  const total = [...sins.values()].reduce((a, b) => a + b, 0) || 1
  const record = (id: string, kind: SwapKind, delta: number, via: 'random' | 'search' = 'random') => {
    const log = { ...(swaps[id] ?? {}) }
    log[kind] = Math.max(0, (log[kind] ?? 0) + delta)
    onSwapsChange({ ...swaps, [id]: log }, via)
  }
  // The swap you last marked done from the recommendation, per identity, so it can be undone in one click.
  const [justDid, setJustDid] = useState<Record<string, SwapKind>>({})
  const [justVia, setJustVia] = useState<Record<string, 'random' | 'search'>>({})
  const didIt = (id: string, kind: SwapKind, via: 'random' | 'search' = 'random') => {
    record(id, kind, 1, via)
    setJustDid({ ...justDid, [id]: kind })
    setJustVia({ ...justVia, [id]: via })
  }
  const undo = (id: string) => {
    const kind = justDid[id]
    if (!kind) return
    record(id, kind, -1, justVia[id] ?? 'random')
    const rest = { ...justDid }
    delete rest[id]
    setJustDid(rest)
  }
  const anyDone = Object.values(swaps).some((l) => Object.values(l).some((n) => (n ?? 0) > 0))

  if (!team.length) return <div className="empty">Pick your team on the Team tab to plan skill swaps.</div>

  return (
    <div className="skills-tab">
      <section className="panel skills-intro">
        <p>
          Shops can replace one copy of a skill with a stronger one: <b>S1 → S2</b> {45 * scale} Cost, <b>S2 → S3</b> {75 * scale}, <b>S1 → S3</b> {120 * scale}.
          A regular shop offers this for one random sinner, once; a Super Shop for 2, plus 1 of your choice with ID Skill Search ({90 * scale} / {150 * scale} / {240 * scale} Cost, or 25 / 50 / 75 Starlight).
          {scale > 1 ? ` Those include Inflation (${scale === 2 ? 'double' : 'triple'} prices).` : ''}
          {superShop ? ' Each pick below shows the Skill Search price too.' : ''}{' '}
          When a shop offers someone, do the swap shown on their card, then press <b>Did it</b> so the plan updates.
        </p>
        {swapsLeft && (
          <p className={`small skills-shop-left${swapsLeft.total === 0 ? ' used' : ''}`}>
            {swapsLeft.total === 0
              ? <>You've used this shop's {swapsLeft.max === 1 ? 'skill swap' : `${swapsLeft.max} skill swaps`}. The next shop has {swapsLeft.max === 1 ? 'another' : 'more'}.</>
              : <>This shop: <b>{swapsLeft.total}</b> of {swapsLeft.max} skill swap{swapsLeft.max === 1 ? '' : 's'} left
                {superShop ? ` (${swapsLeft.random} for the Sinners it offers, ${swapsLeft.search} with ID Skill Search)` : ''}.</>}
          </p>
        )}
        <div className="sin-bar" aria-label="Your team's skills by sin">
          {SIN_ORDER.filter((s) => sins.get(s)).map((s) => (
            <span key={s} className={`sin-seg sinbg-${s}`} style={{ flexGrow: sins.get(s) }} title={`${s}: ${sins.get(s)} skills`}>
              <SinDot sin={s} /> {sins.get(s)}
            </span>
          ))}
        </div>
        <p className="muted small">Skills in your deployed decks by sin ({total}).</p>
        <HowItWorks label="How swaps are judged">
          Each swap is played out: your team takes a few hundred turns with and without it, picking the best skills each
          turn and lining up same-sin skills for Resonance. The gain counts the stronger skill, Resonance
          (Absolute Resonance {sim.anyAreson ? `on ${Math.round(sim.anyAreson * 100)}% of turns now` : 'rare right now'})
          and what your E.G.O can afford (E.G.O lean {lean}{ego.known ? '' : <>, <button className="link-btn" onClick={onOpenTeam}>pick your E.G.O</button></>}).
          Defense skills count too: when a hand skill is a sin short of a chain (above all one a gift you
          own triggers on), the model puts a unit's defense skill in instead; the % on each Def row is how often.
          Skill 3 is the default pick, since it's the strongest skill. A swap into Skill 2 is only suggested when it
          gives something Skill 3 doesn't: hitting several targets when nothing else on your team does, or the
          Resonance a gift you own triggers on, if that part of the gift matters (a part that only adds more of a
          status your team already has plenty of, like Crown of Roses' extra Rupture, doesn't count). {floorsLeft} floor{floorsLeft === 1 ? '' : 's'} left.
        </HowItWorks>
        {anyDone && <button className="link-btn" onClick={() => onSwapsChange({})}>Reset all swaps (new run)</button>}
        {backups.length > 0 && (
          <div className="seg-toggle" role="group" aria-label="Whose swaps to show">
            <button className={!showBackups ? 'on' : ''} aria-pressed={!showBackups} onClick={() => setView('deployed')}>Deployed ({team.length})</button>
            <button className={showBackups ? 'on' : ''} aria-pressed={showBackups} onClick={() => setView('backups')}>Backups ({backups.length})</button>
          </div>
        )}
        {showBackups && (
          <p className="muted small">
            Backups only fight once they substitute in, so each one is played out in your team in place of your last
            deployed unit ({team[team.length - 1]?.sinner}). Swap the deployed units first.
          </p>
        )}
      </section>

      <ol className="skill-cards">
        {plans.map((p) => (
          <li key={p.identity.id} className="card skill-card">
            <header className="skill-head">
              <Portrait identity={p.identity} kind="profile" variant={art} />
              <div>
                <div className="skill-name">{p.identity.sinner}</div>
                <div className="muted small">{p.identity.name}</div>
                <div className="kw-row">{p.identity.keywords.map((k) => <KeywordChip key={k} keyword={k} />)}</div>
              </div>
            </header>
            {p.skills.length < 3 ? (
              <p className="muted small">No skill data for this identity yet.</p>
            ) : (
              <>
                <ul className="skill-deck">
                  {p.skills.map((s) => (
                    <li key={s.slot} className={`skill-row sinborder-${s.sin ?? 'none'}`}>
                      <span className="skill-slot">S{s.slot}</span>
                      <SinDot sin={s.sin} />
                      <span className="skill-title">
                        <span className="skill-title-name">{s.name}</span>
                        {multiTarget(s) && (
                          <span className="skill-aoe" title={(s.weight ?? 1) > 1 ? `Atk Weight ${s.weight}: hits up to ${s.weight} targets` : `Its text can add Atk Weight +${s.weight_bonus} (usually under a condition)`}>
                            {(s.weight ?? 1) > 1 ? `${s.weight} targets` : `+${s.weight_bonus} targets`}
                          </span>
                        )}
                      </span>
                      <span className="muted small">{s.base ?? '?'}{(s.coin_power ?? 0) >= 0 ? '+' : ''}{s.coin_power ?? '?'} ×{s.coins ?? '?'}</span>
                      <span className="skill-copies" title="Copies in the deck">×{p.deck[s.slot]}</span>
                    </li>
                  ))}
                  {p.defense && (
                    <li className={`skill-row skill-def sinborder-${p.defense.sin ?? 'none'}`}
                      title="Defense skill: not in the deck. You can use it in any slot instead of a hand skill, and it counts for Resonance.">
                      <span className="skill-slot">Def</span>
                      <SinDot sin={p.defense.sin} />
                      <span className="skill-title">
                        <span className="skill-title-name">{p.defense.name}</span>
                        <span className="skill-aoe">{DEF_KIND[p.defense.kind]}</span>
                      </span>
                      <span className="muted small">{p.defense.base ?? '?'}{(p.defense.coin_power ?? 0) >= 0 ? '+' : ''}{p.defense.coin_power ?? '?'} ×{p.defense.coins ?? '?'}</span>
                      <span className="skill-copies" title="Turns it fills a Resonance chain instead of a hand skill (battle model)">
                        {p.defenseUse >= 0.005 ? `${Math.round(p.defenseUse * 100)}%` : '–'}
                      </span>
                    </li>
                  )}
                </ul>
                {justDid[p.identity.id] && (swaps[p.identity.id]?.[justDid[p.identity.id]] ?? 0) > 0 && (
                  <p className="muted small skill-did-note">
                    Recorded {LABEL[justDid[p.identity.id]]}. <button className="link-btn" onClick={() => undo(p.identity.id)}>Undo</button>
                  </p>
                )}
                {notOffered?.has(`sinner:${p.identity.id}`) && (
                  <p className="small skill-not-offered">
                    Not offered at this shop: left out of the shop's plan, so it moves on to what's left.{' '}
                    <button className="link-btn" onClick={() => onNotOffered?.(p.identity.id, false)}>It was after all</button>
                  </p>
                )}
                {p.best ? (
                  <div className="skill-best">
                    <div className="skill-best-head">
                      <span><b>If offered:</b> {LABEL[p.best.kind]} <span className="muted small">({p.best.cost} Cost · {gainText(p.best.gain)} team damage)</span></span>
                      <button className="btn small-btn" disabled={!!swapsLeft && swapsLeft.random === 0} title={swapsLeft && swapsLeft.random === 0 ? 'No swaps left at this shop' : "Record this swap; the advice updates for what's left"} onClick={() => didIt(p.identity.id, p.best!.kind)}>I did this</button>
                      <NotOfferedButton id={p.identity.id} off={notOffered} onChange={onNotOffered} />
                    </div>
                    {superShop && <SearchLine s={p.best} used={!!swapsLeft && swapsLeft.search === 0} onDid={() => didIt(p.identity.id, p.best!.kind, 'search')} />}
                    <ul className="reasons">
                      {p.best.pros.map((t) => <li key={t} className="reason reason-good"><span className="reason-icon">+</span>{t}</li>)}
                      {p.best.cons.map((t) => <li key={t} className="reason reason-bad"><span className="reason-icon">−</span>{t}</li>)}
                    </ul>
                  </div>
                ) : p.spare ? (
                  <div className="skill-best skill-spare">
                    <div className="skill-best-head">
                      <span>
                        <b>If you have Cost to spare:</b> {LABEL[p.spare.kind]}{' '}
                        <span className="muted small">({p.spare.cost} Cost · {gainText(p.spare.gain)} team damage)</span>
                      </span>
                      <button className="btn small-btn" disabled={!!swapsLeft && swapsLeft.random === 0} title={swapsLeft && swapsLeft.random === 0 ? 'No swaps left at this shop' : "Record this swap; the advice updates for what's left"} onClick={() => didIt(p.identity.id, p.spare!.kind)}>I did this</button>
                      <NotOfferedButton id={p.identity.id} off={notOffered} onChange={onNotOffered} />
                    </div>
                    {superShop && <SearchLine s={p.spare} used={!!swapsLeft && swapsLeft.search === 0} onDid={() => didIt(p.identity.id, p.spare!.kind, 'search')} />}
                    <ul className="reasons">
                      {p.spare.pros.slice(0, 2).map((t) => <li key={t} className="reason reason-good"><span className="reason-icon">+</span>{t}</li>)}
                      {p.spare.cons.slice(0, 1).map((t) => <li key={t} className="reason reason-bad"><span className="reason-icon">−</span>{t}</li>)}
                    </ul>
                    <p className="muted small">A small gain for the Cost, but it doesn't hurt your team.</p>
                  </div>
                ) : p.options.length ? (
                  <p className="muted small skill-best">
                    Skip it: no swap helps your team{p.options[0].cons[0] ? ` (${p.options[0].cons[0]})` : ''}. To swap anyway, use All swaps below.
                  </p>
                ) : (
                  <p className="muted small skill-best">Nothing left to swap.</p>
                )}
                <details>
                  <summary>All swaps and your record</summary>
                  <ul className="skill-options">
                    {SWAPS.map((sw) => {
                      const o = p.options.find((x) => x.kind === sw.kind)
                      const done = swaps[p.identity.id]?.[sw.kind] ?? 0
                      return (
                        <li key={sw.kind}>
                          <span className="skill-opt-label">{LABEL[sw.kind]}</span>
                          <span className={o?.worth ? 'reason-good small' : 'muted small'}>
                            {o ? `${o.worth ? 'worth it' : 'not worth it'} · ${gainText(o.gain)}` : 'nothing left to swap'}
                          </span>
                          <span className="skill-done">
                            <button className="vestige-btn" aria-label={`Undo ${LABEL[sw.kind]}`} disabled={!done} onClick={() => record(p.identity.id, sw.kind, -1)}>−</button>
                            <span>{done}</span>
                            <button className="btn small-btn" disabled={!o} onClick={() => record(p.identity.id, sw.kind, 1)}>Did it</button>
                          </span>
                          {o && o.cons.length > 0 && <span className="muted small skill-opt-why">{o.cons[0]}</span>}
                        </li>
                      )
                    })}
                  </ul>
                </details>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

const SEARCH_STARLIGHT: Record<SwapKind, number> = { '1to2': 25, '2to3': 50, '1to3': 75 }

/** "The shop's Skill Replacement wasn't for this Sinner" (even after refreshing): hidden once marked. */
function NotOfferedButton({ id, off, onChange }: { id: string; off?: Set<string>; onChange?: (id: string, on: boolean) => void }) {
  if (!onChange || off?.has(`sinner:${id}`)) return null
  return (
    <button className="link-btn small" onClick={() => onChange(id, true)}
      title="This shop didn't offer this Sinner's Skill Replacement (even after refreshing): leave it out and show what's left">Not offered here</button>
  )
}

/**
 * At a Super Shop: the same swap through ID Skill Search, where you pick the Sinner (Finley,
 * 2026-11-15; wiki: 90 / 150 / 240 Cost or 25 / 50 / 75 Starlight). Worth it at that price when its
 * value per Cost still clears the "worth buying" bar.
 */
function SearchLine({ s, onDid, used = false }: { s: SwapAdvice; onDid: () => void; used?: boolean }) {
  const worth = s.score * (s.cost / s.search) >= SWAP_WEIGHTS.worth
  return (
    <div className="skill-search">
      <span className="small">
        <b>Or pick it (ID Skill Search):</b> {s.search} Cost or {SEARCH_STARLIGHT[s.kind]} Starlight, no waiting for the shop to offer {''}
        this Sinner. <span className={worth ? 'good' : 'muted'}>{worth ? 'Worth it at that price too.' : 'Pricier than it\'s worth in Cost; fine with spare Starlight.'}</span>
      </span>
      <button className="btn small-btn" disabled={used} title={used ? 'This Super Shop\'s ID Skill Search is used' : 'Record this swap, bought with ID Skill Search'} onClick={onDid}>I picked it</button>
    </div>
  )
}
