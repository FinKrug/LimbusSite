import { useMemo } from 'react'
import type { CostKeep } from '../lib/costkeep'
import { WORTH, explainMove, heldBack, missingId, recipeBuys, shopPlan, worthLabel, type RecipeBuy, type MoveKind, type ShopFusions, type ShopMove, type ShopSwapsDone } from '../lib/shopoverview'
import { KeepLine } from './ShopAdvice'
import { SAVE, meterAfter, type SaveAdvice } from '../lib/costsave'
import type { RefreshAdvice } from '../lib/shoprefresh'
import { priceScale, pricesFor } from '../lib/shopprices'
import { GiftIcon } from './GiftIcon'
import { ShopRefresh, useRefreshAdvice } from './ShopRefresh'
import type { Buffs } from '../lib/buffeffects'
import type { GiftScore, RunContext } from '../lib/scoring'

interface Props {
  moves: ShopMove[]
  /** Owned gifts and a deployed team: without them there's nothing to compare. */
  hasTeam: boolean
  hasGifts: boolean
  keep?: CostKeep | null
  /** Floors left (swaps and upgrades pay off over them). */
  floorsLeft: number
  onOpen: (tab: 'gifts' | 'upgrades' | 'skills' | 'fusion') => void
  /** Fusing: free, so it's done first (lib/shopoverview.ts `shopFusions`). */
  fusions: ShopFusions
  onDone: (m: ShopMove) => void
  /** Skill swaps done at this shop, and how many it still allows (1 at a regular shop, 3 at a Super Shop). */
  swapsDone?: ShopSwapsDone
  swapsLeft?: { total: number; max: number }
  /** The move just marked done, to undo it. */
  justDone?: ShopMove | null
  onUndo?: () => void
  onOpenTeam: () => void
  cost: number | null
  onCostChange: (c: number | null) => void
  /** For the refresh advice. */
  refresh: { ctx: RunContext; ranked: GiftScore[]; availableNow: Set<string>; buffs: Buffs; superShop: boolean; onSpend: (amount: number, label: string) => void; saveBar?: number }
  /** Save or spend on this floor (costsave.ts), and the Super Shop chance shown in the shop. */
  save?: SaveAdvice
  /** The chance you entered for this floor's shop, and Cost marked spent here since (save.meter is the two together). */
  meterEntered?: { pct: number | null; spent?: number } | null
  onMeterChange?: (pct: number | null) => void
  /** What this shop didn't have (left out of the moves already), to put back; and marking one. */
  missing?: { id: string; name: string }[]
  onMissing?: (m: ShopMove) => void
  onPutBack?: (id: string) => void
  /** Gifts bought since the shop last rolled: it only shows so many at a time. */
  boughtThisRoll?: number
}

const KIND: Record<MoveKind, { label: string; tab: 'gifts' | 'upgrades' | 'skills' | 'fusion'; done: string; open: string }> = {
  fuse: { label: 'Fuse', tab: 'fusion', done: 'Fused it', open: 'Open Fuse' },
  buy: { label: 'Buy', tab: 'gifts', done: 'Bought it', open: 'Open Buy' },
  enhance: { label: 'Enhance', tab: 'upgrades', done: 'Enhanced it', open: 'Open Enhance' },
  swap: { label: 'Skill swap', tab: 'skills', done: 'Swapped it', open: 'Open Skill swaps' },
}
const SWAP_TEXT = { '1to2': 'Skill 1 → Skill 2', '2to3': 'Skill 2 → Skill 3', '1to3': 'Skill 1 → Skill 3' } as const
const SWAP_SHORT = { '1to2': 'S1 → S2', '2to3': 'S2 → S3', '1to3': 'S1 → S3' } as const
/** ID Skill Search's Starlight price (wiki: 25 / 50 / 75). */
const SEARCH_STARLIGHT = { '1to2': 25, '2to3': 50, '1to3': 75 } as const
const pct = (x: number) => `${Math.round(x * 100)}%`
const label = (m: ShopMove) => (m.pick ? 'Skill search' : KIND[m.kind].label)

/** A move's name; with `icon`, the gift's picture before it (Finley, 2026-11-24: see what the gift looks like). */
function title(m: ShopMove, icon?: number) {
  const pic = icon && m.gift ? <GiftIcon gift={m.gift} size={icon} /> : null
  if (m.kind === 'buy') return <span className="move-title">{pic}<b>{m.gift!.name}</b></span>
  if (m.kind === 'enhance') return <span className="move-title">{pic}<span><b>{m.gift!.name}</b> to {'+'.repeat(m.to!)}</span></span>
  if (m.kind === 'fuse') return <span className="move-title">{pic}<span><b>{m.gift!.name}</b> <span className="muted">from {m.uses!.map((g) => g.name).join(' + ')}</span></span></span>
  return <><b>{m.identity!.name}</b> <span className="muted">{SWAP_TEXT[m.swap!]}{m.pick ? ', picked with ID Skill Search' : ''}</span></>
}

function detail(m: ShopMove): string {
  if (m.kind === 'buy') return [...m.why, 'if the shop has it'].join(' · ')
  if (m.kind === 'enhance') return m.from ? `From + to ++: the full effect` : 'Upgrade a gift you have'
  const gain = m.gain ?? 0
  const what = `${m.skillTo} replaces a copy of ${m.skillFrom}: ${gain >= 0 ? '+' : ''}${(gain * 100).toFixed(1)}% team value per turn`
  return m.pick ? `${what} · you choose ${m.identity!.sinner}, no luck needed (or pay ${SEARCH_STARLIGHT[m.swap!]} Starlight instead of Cost)`
    : `${what} · if the shop offers it for ${m.identity!.sinner}`
}

/**
 * Shop overview (lib/shopoverview.ts): buying, enhancing and skill swaps on one list, best value
 * per Cost for your team first, plus what to do with the Cost you have.
 */
export function ShopOverview({ moves, hasTeam, keep = null, floorsLeft, onOpen, onDone, onOpenTeam, justDone = null, onUndo, refresh, cost, onCostChange: setCost, fusions, swapsDone, swapsLeft, save, meterEntered = null, onMeterChange, missing = [], onMissing, onPutBack, boughtThisRoll = 0 }: Props) {
  const superShop = refresh.superShop
  // Inflation (an adversity) multiplies every shop price from the floor after it's chosen.
  const scale = priceScale(refresh.ctx.run)
  const plan = useMemo(() => (cost === null ? null : shopPlan(moves, cost, keep, { superShop, done: swapsDone, save })), [moves, cost, keep, superShop, swapsDone, save])
  // Without your Cost, the plan lists only what beats saving it.
  const steps = useMemo(() => plan ?? shopPlan(moves, 1e9, keep, { superShop, done: swapsDone, save: save ? { ...save, spareBar: undefined } : undefined }),
    [plan, moves, keep, superShop, swapsDone, save])
  const refreshPlan = useRefreshAdvice({ ...refresh, moves, cost })
  // Recipes the shop can finish with pieces bought together (Pocket Watch: Type L), when there's the
  // Cost for them on top of the plan without dipping into what later floors need (or they beat saving).
  const toFuse = useMemo(() => {
    let left = (cost ?? Infinity) - steps.spent
    return recipeBuys(refresh.ctx, refresh.availableNow, fusions.recipes).filter((r) => {
      const fits = cost === null ? r.ratio >= (save ? save.bar - save.meterBonus : WORTH)
        : left - r.cost >= (save?.keep ?? 0) || r.ratio >= (save ? save.bar - save.meterBonus : WORTH)
      if (fits) left -= r.cost
      return fits && left >= 0
    }).map((r) => ({ r, moves: r.buy.map((g): ShopMove => ({
      kind: 'buy', key: `buy:${g.id}`, cost: pricesFor(refresh.ctx).gift(g) ?? 0, ratio: r.ratio, gift: g, chance: true, why: [`Piece of ${r.result.name}`],
    })) }))
  }, [refresh.ctx, refresh.availableNow, fusions.recipes, cost, steps.spent, save])
  // A Super Shop offers 2 Sinners: the plan's random swaps show as one line.
  const randomSwaps = plan?.moves.filter((m) => m.kind === 'swap' && !m.pick) ?? []
  const firstRandom = randomSwaps[0]
  const randomCount = randomSwaps.length
  if (!hasTeam) {
    return (
      <section className="panel shop-home">
        <h2>What to spend on</h2>
        <p className="muted">Pick your team first: buying, enhancing and skill swaps are all judged by what they do for it.</p>
        <button className="btn" onClick={onOpenTeam}>Open Team</button>
      </section>
    )
  }
  return (
    <div className="shop-home">
      <ShopPlanSteps steps={steps} costKnown={cost !== null} cost={cost} setCost={setCost} save={save ?? null} refresh={refreshPlan}
        recipes={fusions.recipes} ideas={fusions.ideas.length} onDone={onDone} onMissing={onMissing} onOpen={onOpen}
        boughtThisRoll={boughtThisRoll} swapsLeft={swapsLeft} superShop={superShop} hard={refresh.ctx.run.difficulty !== 'normal'}
        justDone={justDone} onUndo={onUndo} lost={plan?.lost ?? 0} toFuse={toFuse}
        firstRandom={firstRandom} randomCount={randomCount} swapFor={plan?.swapFor ?? steps.swapFor} />
      {onPutBack && missing.length > 0 && <section className="panel"><MissingLine items={missing} onPutBack={onPutBack} /></section>}

      <ShopRefresh {...refresh} moves={moves} cost={cost} />

      <details className="panel shop-more">
        <summary><span className="shop-more-title">Every option, ranked</span> <span className="muted small">all {moves.length} buys, upgrades and skill swaps worth it, best value per Cost first · {floorsLeft} floor{floorsLeft === 1 ? '' : 's'} left</span></summary>
        {moves.length === 0 ? <p className="muted">Nothing here helps your team right now: save the Cost for the next floor.</p> : (
          <ul className="shop-home-list">
            {moves.map((m, i) => {
              const w = worthLabel(m.ratio)
              return (
                <li key={m.key} className="shop-move">
                  <span className="shop-move-n">{i + 1}</span>
                  <div className="shop-move-body">
                    <div className="move-head"><span className={`kind-tag kind-${m.kind}`}>{label(m)}</span> {title(m, 32)}</div>
                    <div className="muted small">{detail(m)}</div>
                    <MoveWhyDetails m={m} />
                  </div>
                  <div className="shop-move-side">
                    <span className={`worth worth-${w.cls}`} title={`${m.ratio.toFixed(2)}× a typical good shop gift's value per Cost`}>{w.text}</span>
                    <span className="small">{m.cost} Cost</span>
                    <button className="link-btn small" onClick={() => onDone(m)}>{m.pick ? 'Picked it' : KIND[m.kind].done}</button>
                    {onMissing && missingId(m) && (
                      <button className="link-btn small not-there" onClick={() => onMissing(m)}
                        title="It isn't in this shop (even after refreshing): leave it out and show what's left">
                        {m.kind === 'swap' ? `${m.identity!.sinner} not offered` : 'Not in the shop'}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <p className="muted small">
          Value per Cost compared with a typical good gift from this shop. Fusing isn't listed: see Fuse for recipes you're close to.
          {' '}Skill swaps come two ways: <b>Skill Replacement</b> ({[45, 75, 120].map((n) => n * scale).join(' / ')}) is for whichever Sinner the shop rolled;
          {' '}<b>ID Skill Search</b> ({[90, 150, 240].map((n) => n * scale).join(' / ')}, or 25 / 50 / 75 Starlight) lets you pick the Sinner, and only Super Shops have it
          {superShop ? '' : ' (switch to Super Shop at the top of the page when you\'re in one)'}.
        </p>
      </details>

      {(fusions.recipes.length > 0 || fusions.ideas.length > 0) && (
        <details className="panel shop-fuse shop-more">
          <summary><span className="shop-more-title">Fusing</span> <span className="muted small">free: {fusions.recipes.length ? `${fusions.recipes.length} recipe${fusions.recipes.length > 1 ? 's' : ''} ready` : ''}{fusions.recipes.length && fusions.ideas.length ? ', ' : ''}{fusions.ideas.length ? `${fusions.ideas.length} random fusion idea${fusions.ideas.length > 1 ? 's' : ''}` : ''}</span></summary>
          <p className="muted small">Fusing costs no Cost, so do it before buying: what you get can change what's worth buying, and the gifts that go in aren't worth enhancing.</p>
          <ul className="shop-home-list">
            {fusions.recipes.map((r) => (
              <li key={r.move.key} className="shop-move">
                <span className="shop-move-n">★</span>
                <div className="shop-move-body">
                  <div><span className="kind-tag kind-fuse">Recipe</span> {title(r.move)}</div>
                  <div className="muted small">{r.needsSuper ? 'Needs 5 slots: only a Super Shop can fuse it.' : 'You have every piece. A recipe always gives this gift.'}</div>
                </div>
                <div className="shop-move-side">
                  <span className="small">Free</span>
                  <button className="link-btn small" disabled={r.needsSuper} onClick={() => onDone(r.move)}>Fused it</button>
                </div>
              </li>
            ))}
            {fusions.ideas.map((i) => (
              <li key={i.keyword + i.ingredients.map((x) => x.gift.id).join()} className="shop-move">
                <span className="shop-move-n">?</span>
                <div className="shop-move-body">
                  <div><span className="kind-tag kind-fuse">Random</span> A Tier {i.forecast.tier} <b>{i.keyword}</b> gift <span className="muted">from {i.ingredients.map((x) => x.gift.name).join(' + ')}</span></div>
                  <div className="muted small">
                    {i.chase ? <>Last chance at <b>{i.chase.gift.name}</b> this run. </> : null}
                    {pct(i.forecast.targetOdds)} chance of one that helps your team{i.forecast.targets.length ? <> (like {i.forecast.targets.slice(0, 3).map((t) => t.gift.name).join(', ')})</> : null}; these gifts do little for it now.
                  </div>
                </div>
                <div className="shop-move-side">
                  <span className="small">Free</span>
                  <button className="link-btn small" onClick={() => onOpen('fusion')}>Open Fuse</button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}


      {save && (
        <details className="panel shop-more">
          <summary><span className="shop-more-title">Save or spend: why</span> <span className="muted small">how much Cost later floors need, the Super Shop chance, and why each kind of buy is or isn't worth it now</span></summary>
          {cost !== null && plan && <CostVerdict plan={plan} moves={moves} save={save} cost={cost}
            hard={refresh.ctx.run.difficulty !== 'normal'} floor={refresh.ctx.run.floor ?? 1} floors={refresh.ctx.run.floors} />}
          <SaveLine save={save} plan={plan} cost={cost} entered={meterEntered} onMeterChange={onMeterChange} hard={refresh.ctx.run.difficulty !== 'normal'} floor={refresh.ctx.run.floor} floors={refresh.ctx.run.floors} />
          <p className="small muted">
            The plan is a <b>list of what's worth buying</b>, not Cost you need to use up. Shops are random, so you often won't find these
            gifts: don't spend the rest on gifts that do little for your team just to use it up. Cost you don't spend comes with you to the next floor.
          </p>
          {keep && <KeepLine keep={keep} cost={cost} />}
        </details>
      )}
    </div>
  )
}

/**
 * The shop as one plan, in the order you'd do it (Finley, 2026-12-19: "your shop is just too all
 * over the place ... It's hard to actually know what I'm going for"): fuse (free), buy what the
 * shop has from the list, skill swaps, enhance, then refresh for what you didn't find, then stop
 * and keep the rest. Every part comes from the same plan as the dropdowns below.
 */
function ShopPlanSteps({ steps, costKnown, cost, setCost, save, refresh: a, recipes, ideas, onDone, onMissing, onOpen, boughtThisRoll,
  swapsLeft, superShop, hard, justDone, onUndo, lost, firstRandom, randomCount, swapFor, toFuse }: {
  steps: { moves: ShopMove[]; spent: number }
  costKnown: boolean; cost: number | null; setCost: (c: number | null) => void
  save: SaveAdvice | null; refresh: RefreshAdvice
  recipes: ShopFusions['recipes']; ideas: number
  onDone: (m: ShopMove) => void; onMissing?: (m: ShopMove) => void; onOpen: Props['onOpen']
  boughtThisRoll: number; swapsLeft?: { total: number; max: number }; superShop: boolean; hard: boolean
  justDone: ShopMove | null; onUndo?: () => void; lost: number
  firstRandom?: ShopMove; randomCount: number; swapFor: ShopMove[]
  /** Pieces to buy together to fuse a recipe (lib/shopoverview.ts recipeBuys), as buy moves. */
  toFuse: { r: RecipeBuy; moves: ShopMove[] }[]
}) {
  const pieceIds = new Set(toFuse.flatMap((x) => x.r.buy.map((g) => g.id)))
  const buys = steps.moves.filter((m) => m.kind === 'buy' && !pieceIds.has(m.gift!.id))
  // Cost of the pieces, less any already counted as a buy in the plan.
  const fuseCost = toFuse.reduce((t, x) => t + x.r.cost, 0)
    - steps.moves.filter((m) => m.kind === 'buy' && pieceIds.has(m.gift!.id)).reduce((t, m) => t + m.cost, 0)
  const spent = steps.spent + fuseCost
  const swaps = steps.moves.filter((m) => m.kind === 'swap' && !(!m.pick && m !== firstRandom))
  const ups = steps.moves.filter((m) => m.kind === 'enhance')
  const ready = recipes.filter((r) => !r.needsSuper || superShop)
  // The shop shows this many gifts per roll; a bought one leaves an empty slot until you refresh.
  const rollFull = buys.length + pieceIds.size > 0 && boughtThisRoll >= a.slots
  const keepLeft = cost === null ? null : Math.max(0, cost - spent)
  const notThere = (m: ShopMove, text = 'not there') => onMissing && missingId(m) && (
    <button className="link-btn small not-there" onClick={() => onMissing(m)}
      title="It isn't in this shop (even after refreshing): leave it out and show what's left">{text}</button>)
  const done = (m: ShopMove) => <button className="link-btn small" onClick={() => onDone(m)}>{m.pick ? 'Picked it' : KIND[m.kind].done}</button>
  // Refreshing: the same steps as the panel below.
  const n = (kind: 'normal' | 'keyword', free: boolean) => a.steps.filter((x) => x.kind === kind && x.free === free).length
  const paid = a.steps.filter((x) => !x.free)
  const kw = a.keyword?.keyword
  const refreshParts = [
    n('keyword', true) ? `${n('keyword', true)} free keyword refresh${n('keyword', true) > 1 ? 'es' : ''}${kw ? ` picking ${kw}` : ''}` : '',
    n('normal', true) ? `${n('normal', true)} free refresh${n('normal', true) > 1 ? 'es' : ''}` : '',
    paid.length ? `up to ${paid.length} paid (${paid.reduce((t, x) => t + x.price, 0)} Cost${paid.some((x) => x.kind === 'keyword') && kw ? `, keyword ones picking ${kw}` : ''})` : '',
  ].filter(Boolean)
  const lookFor = [...buys.map((m) => m.gift!.name), ...a.wanted.map((w) => w.gift.name)].filter((x, k, l) => l.indexOf(x) === k).slice(0, 4)
  return (
    <section className="panel shop-plan">
      <header className="shop-plan-head">
        <h2>Your plan at this shop</h2>
        <label className="shop-plan-cost">Cost you have <input type="number" min={0} step={1} inputMode="numeric" value={cost ?? ''} placeholder="e.g. 450"
          onChange={(e) => setCost(e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))))} /></label>
      </header>
      {!costKnown && <p className="small hint">Enter the Cost you have for how much to spend and how much to keep. Until then the plan lists only what beats saving it.</p>}
      <ol className="plan-steps">
        {ready.length > 0 && (
          <li>
            <b>Fuse first, it's free:</b>
            <ul className="plan-items">
              {ready.map((r) => <li key={r.move.key}>{title(r.move)} {done(r.move)}</li>)}
            </ul>
          </li>
        )}
        {toFuse.length > 0 && (
          <li>
            <b>Buy these together to fuse them (free):</b>
            <span className="small muted"> one alone makes nothing extra.</span>
            <ul className="plan-items">
              {toFuse.map(({ r, moves: ms }) => (
                <li key={r.result.id}>
                  {ms.map((m, k) => <span key={m.key} className="plan-piece">{k > 0 && '+ '}{title(m, 18)} <span className="muted small">{m.cost}</span> {done(m)} {notThere(m)}</span>)}
                  <span>→ <b>{r.result.name}</b> <span className="muted small">(Tier {r.result.tier}, {r.cost} Cost for both)</span></span>
                </li>
              ))}
            </ul>
          </li>
        )}
        {buys.length > 0 ? (
          <li>
            <b>{rollFull ? `You've bought all ${a.slots} gifts this roll showed:` : 'Buy these if the shop has them, best first:'}</b>
            <span className="small muted"> {rollFull
              ? 'refresh (below) for more of them.'
              : `the shop shows ${a.slots} at a time, ${boughtThisRoll ? `and you've bought ${boughtThisRoll} since it last rolled` : 'so buy the ones it has, then refresh for the rest'}.`}</span>
            <ul className={`plan-items${rollFull ? ' plan-items-wait' : ''}`}>
              {buys.map((m) => <li key={m.key}>{title(m, 18)} <span className="muted small">{m.cost}</span> {done(m)} {notThere(m)}</li>)}
            </ul>
          </li>
        ) : costKnown && !toFuse.length && (
          <li><b>Buy nothing here</b> <span className="small muted">unless the shop shows something on the list below: nothing it can sell beats keeping the Cost.</span></li>
        )}
        {swaps.length > 0 && (
          <li>
            <b>Skill swaps, if the shop offers them:</b>
            {swapsLeft && <span className="small muted"> this shop allows {swapsLeft.max}, {swapsLeft.total} left.</span>}
            <ul className="plan-items">
              {swaps.map((m) => (
                <li key={m.key}>
                  {!m.pick && swapFor.length > 1
                    ? <>{randomCount > 1 ? `${randomCount} for` : 'For'} whichever Sinner{randomCount > 1 ? 's' : ''} the shop offers: {swapFor.slice(0, 5).map((x, k) => (
                      <span key={x.key} title={x.identity!.name}>{k > 0 && ', '}<b>{x.identity!.sinner}</b> <span className="muted">({SWAP_SHORT[x.swap!]})</span></span>
                    ))} <span className="muted small">{m.cost} each</span> {onMissing && <button className="link-btn small not-there" onClick={() => swapFor.forEach(onMissing)}>none offered</button>}</>
                    : <>{title(m)} <span className="muted small">{m.cost}</span> {done(m)} {notThere(m, `${m.identity!.sinner} not offered`)}</>}
                </li>
              ))}
            </ul>
          </li>
        )}
        {ups.length > 0 && (
          <li>
            <b>Enhance:</b>
            <ul className="plan-items">
              {ups.map((m) => <li key={m.key}>{title(m, 18)} <span className="muted small">{m.cost}</span> {done(m)}</li>)}
            </ul>
          </li>
        )}
        <li>
          {a.steps.length === 0
            ? <><b>Don't refresh:</b> <span className="small">it isn't worth the price here.</span></>
            : <>
              <b>Then refresh:</b> {refreshParts.join(', ')}.{' '}
              <span className="small">Buy what you want first, since a refresh replaces every gift in the shop.
                {lookFor.length > 0 && <> Look for {lookFor.join(', ')}{a.wanted.length > lookFor.length ? ' and the rest of the list' : ''}.</>}
              </span>
            </>}
        </li>
        <li>
          {keepLeft === null
            ? <span className="small muted">Then stop. Enter your Cost above to see how much to keep.</span>
            : <><b>Then stop and keep the rest:</b> <span className="small">about {keepLeft} Cost if everything above shows up
              {save && save.keep > 0 ? ` (later floors are likely to need about ${save.keep})` : ''}.
              {lost > 0 ? ` Spending this much costs ${lost} of next floor's Cumulating Starcloud bonus.` : ''}</span></>}
        </li>
      </ol>
      {hard && save && save.meter !== null && (
        <p className="small muted">Super Shop chance: about {save.meter}% now, about {meterAfter(save.meter, spent)}% after this plan.</p>
      )}
      {ideas > 0 && ready.length === 0 && (
        <p className="small muted">A random fusion of spare gifts could help: see <b>Fusing</b> below, or <button className="link-btn small" onClick={() => onOpen('fusion')}>open Fuse</button>.</p>
      )}
      {justDone && (
        <p className="small done-note" role="status">
          Marked done: {label(justDone).toLowerCase()} {title(justDone)}. The plan is updated for it.
          {' '}{onUndo && <button className="link-btn" onClick={onUndo}>Undo</button>}
        </p>
      )}
    </section>
  )
}

/** "Why?" for a move: the summary, and the steps behind it when opened (Finley, 2026-11-23). */
function MoveWhyDetails({ m }: { m: ShopMove }) {
  const x = explainMove(m)
  if (!x) return null
  return (
    <details className="move-why small">
      <summary><span className="move-why-q">Why?</span> {x.summary}</summary>
      <ol>{x.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
    </details>
  )
}

/** What this floor's shop didn't have, left out of its advice, each with a way to put it back. */
export function MissingLine({ items, onPutBack }: { items: { id: string; name: string }[]; onPutBack: (id: string) => void }) {
  if (!items.length) return null
  return (
    <p className="small muted missing-line">
      Not in this shop, so left out: {items.map((x, k) => (
        <span key={x.id}>{k > 0 && ', '}<b>{x.name}</b> <button className="link-btn small" onClick={() => onPutBack(x.id)}>put back</button></span>
      ))}. A new floor's shop starts fresh.
    </p>
  )
}

/**
 * The straight answer to "I have this much Cost: what do I do here?" (Finley, 2026-12-18: "if I have
 * 1661 cost, should I buy anything? Should I go for this floor's gifts and nothing else? Should I
 * enhance? Do I care about getting super shop to 100% or should I wait it out and save more cost?").
 * Built from the same plan as the shopping list: moves worth at least the save bar, best first.
 */
function CostVerdict({ plan, moves, save: s, cost, hard, floor, floors }: {
  plan: { moves: ShopMove[]; spent: number }; moves: ShopMove[]; save: SaveAdvice; cost: number; hard: boolean; floor: number; floors: number
}) {
  const sum = (ms: ShopMove[]) => ms.reduce((a, m) => a + m.cost, 0)
  const names = (ms: ShopMove[]) => ms.slice(0, 3).map((m, k) => <span key={m.key}>{k > 0 && ', '}<b>{m.gift?.name ?? m.identity?.name}</b></span>)
  const more = (ms: ShopMove[]) => (ms.length > 3 ? ` and ${ms.length - 3} more` : '')
  const buys = plan.moves.filter((m) => m.kind === 'buy')
  // Gifts outside the main pool are this floor's pack's: no other shop sells them.
  const onlyHere = buys.filter((m) => m.gift && !m.gift.pools.includes('main'))
  const anyShop = buys.filter((m) => !onlyHere.includes(m))
  const enhances = plan.moves.filter((m) => m.kind === 'enhance')
  const swaps = plan.moves.filter((m) => m.kind === 'swap')
  const bestEnhance = moves.find((m) => m.kind === 'enhance')
  const bar = worthLabel(Math.max(WORTH, s.bar - s.meterBonus))
  const saving = s.stage === 'save'
  const keep = cost - plan.spent
  const finalFloor = floor >= floors
  const until = saving ? ` for floors ${floor + 1}–${s.spendBy}` : s.stage === 'last' && floors > s.spendBy ? ` for floors ${s.spendBy + 1}–${floors}` : ''

  // Super Shop: what reaching 100% would take, and what that's worth (1% = 1% of a Super Shop's edge).
  const showMeter = hard && floor < floors
  const from = s.meter ?? SAVE.superBase
  const after = meterAfter(from, plan.spent)
  const toFull = Math.max(0, (100 - from) * SAVE.superPer - plan.spent)
  const fullWorth = Math.round((100 - after) * SAVE.superValue / 100)

  return (
    <div className="cost-verdict">
      <p className="cost-verdict-head">
        {plan.moves.length === 0
          ? <><b>With {cost} Cost: buy nothing here.</b> {saving ? <>Nothing on offer is worth more than what that Cost buys later (it would need to be <b>{bar.text}</b> or better).</> : <>Nothing here helps your team enough.</>} Keep all {cost}{until}.</>
          : finalFloor
            ? <><b>With {cost} Cost: spend up to {plan.spent} here.</b> {keep > 0 ? `The other ${keep} has nothing here worth buying, and Cost is no use after the run.` : ''}</>
            : <><b>With {cost} Cost: spend up to {plan.spent} here, keep at least {keep}</b>{until}.{plan.moves.some((m) => m.chance) ? ' Only if these show up: shops are random.' : ''}</>}
      </p>
      <ul className="cost-verdict-list small">
        {onlyHere.length > 0 && <li><b>This floor's gifts: yes.</b> {names(onlyHere)}{more(onlyHere)} ({sum(onlyHere)}): only this pack's shop sells them, so it's now or never.</li>}
        {anyShop.length > 0
          ? <li><b>Other gifts: {names(anyShop)}{more(anyShop)}</b> ({sum(anyShop)}). Any shop can sell these, but they're worth more now than the Cost is later.</li>
          : saving && <li><b>Other gifts: wait.</b> None that any shop sells beats keeping the Cost; they can turn up on later floors.</li>}
        {enhances.length > 0
          ? <li><b>Enhance: yes,</b> {names(enhances)}{more(enhances)} ({sum(enhances)}).</li>
          : bestEnhance
            ? <li><b>Enhance: not yet.</b> The best upgrade, <b>{bestEnhance.gift!.name}</b> to {'+'.repeat(bestEnhance.to!)} ({worthLabel(bestEnhance.ratio).text}), is worth less than keeping the Cost. Upgrades don't sell out, so do them {saving ? `by floor ${s.spendBy}` : 'when there\'s Cost to spare'}.</li>
            : null}
        {swaps.length > 0 && <li><b>Skill swaps: yes,</b> {swaps.length} ({sum(swaps)}).</li>}
        {showMeter && (after >= 100
          ? <li><b>Super Shop:</b> the plan already takes the chance to 100%.</li>
          : <li><b>Super Shop: don't spend just to reach 100%.</b> From {s.meter === null ? `${SAVE.superBase}% (enter the shop's chance below)` : `${from}%`}, the plan takes it to about {after}%.
            {' '}Getting to 100% would take about <b>{toFull}</b> more Cost on things that aren't worth it, for an edge worth about {fullWorth} Cost. And waiting
            {' '}loses nothing: the chance stays until a Super Shop shows up, so Cost you spend on later floors raises it just the same.</li>)}
      </ul>
    </div>
  )
}

/**
 * Save or spend on this floor (costsave.ts, Finley 2026-11-23): early on, keep Cost for the strong
 * gifts later theme packs' shops sell; spend it all by the run's last floor (floor 10 of a 15-floor
 * run, keeping a little for 11-15). On Hard, spending also raises the next shop's Super Shop chance.
 */
function SaveLine({ save: s, plan, cost, entered, onMeterChange, hard, floor, floors }: {
  save: SaveAdvice; plan: { spent: number } | null; cost: number | null; entered: { pct: number | null; spent?: number } | null
  onMeterChange?: (pct: number | null) => void; hard: boolean; floor: number | null; floors: number
}) {
  const since = entered?.spent ?? 0
  const f = floor ?? 1
  const w = worthLabel(s.bar)
  return (
    <div className={`save-line save-${s.stage}`}>
      {s.stage === 'save' && <p className="small">
        <b>Floor {f}: save for later.</b> Buy now only what's <b>{w.text}</b> or better: Cost you keep is worth about that much
        {' '}on the {s.floorsLeft} floor{s.floorsLeft === 1 ? '' : 's'} before floor {s.spendBy}
        {s.later.length > 0 && <>, like {s.later.map((x, k) => <span key={x.gift.id}>{k > 0 && ', '}<b>{x.gift.name}</b> <span className="muted">(F{x.floor}, {x.pack!.name})</span></span>)}, which only those packs' shops sell</>}.
        {' '}Spend it all by floor {s.spendBy}{floors > s.spendBy ? ` (after that, adversities like Inflation make gifts dear)` : ': it\'s no use after the run ends'}.
        {s.keep > 0 && (cost !== null && cost > s.keep
          ? <> But that's only for the Cost later floors are likely to need, <b>about {s.keep}</b>: the other <b>{cost - s.keep}</b> you have is spare, so anything <b>{worthLabel(s.spareBar).text}</b> or better here is worth buying with it, best first.</>
          : <> Later floors are likely to need <b>about {s.keep}</b>{cost !== null ? `, and you have ${cost}` : ''}: enter your Cost to see how much of it is spare.</>)}
      </p>}
      {s.stage === 'last' && <p className="small">
        <b>{floors > s.spendBy ? `Floor ${f}: spend most of your Cost now.` : `Last floor: spend it all.`}</b>
        {floors > s.spendBy
          ? <> From floor {s.spendBy + 1} on, adversities like Inflation make gifts much dearer. {cost !== null && heldBack(cost, s.reserve) > 0 ? <> The plan keeps about <b>{heldBack(cost, s.reserve)}</b> for one or two things you need there.</> : <> Keep a little for one or two things you need there.</>}</>
          : <> Cost is no use after the run ends: anything that helps your team is worth buying.</>}
      </p>}
      {s.stage === 'late' && <p className="small">
        {f >= floors ? <><b>Last floor: spend what's left</b> on anything that helps.</> : <><b>Floor {f}: buy only what you need.</b> Cost is scarce from here, and adversities like Inflation make gifts dear.</>}
      </p>}
      {hard && s.meterBonus > 0 && (
        <p className="small muted save-meter">
          <label>Super Shop chance shown at the top of this shop{' '}
            <input type="number" min={0} max={100} inputMode="numeric" value={entered?.pct ?? ''} placeholder="%" aria-label="Super Shop chance, %"
              onChange={(e) => onMeterChange?.(e.target.value === '' ? null : Math.max(0, Math.min(100, Math.round(Number(e.target.value)))))} />%</label>
          {' '}Every 20 Cost you spend adds 1% for the next shop
          {s.meter !== null && since > 0 ? <>: with the <b>{since}</b> you've marked spent here since, it's about <b>{s.meter}%</b> now</> : null}
          {s.meter !== null && plan && plan.spent > 0 ? <>{since > 0 ? ', and' : ':'} the rest of the plan ({plan.spent}) would make it about <b>{meterAfter(s.meter, plan.spent)}%</b></> : null}.
          {' '}A Super Shop shows 7 gifts, so spending also pays off that way.
        </p>
      )}
    </div>
  )
}
