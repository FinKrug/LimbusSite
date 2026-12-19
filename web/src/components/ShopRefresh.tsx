import { useMemo, useState } from 'react'
import type { Buffs } from '../lib/buffeffects'
import type { GiftScore, RunContext } from '../lib/scoring'
import type { ShopMove } from '../lib/shopoverview'
import { REFRESH, refreshAdvice, refreshPrice, type GiftHunt, type RefreshAdvice, type RefreshStep } from '../lib/shoprefresh'
import { usePersistentState } from '../lib/storage'
import { pricesFor } from '../lib/shopprices'
import { GiftLabel } from './bits'

interface Props {
  ctx: RunContext
  ranked: GiftScore[]
  availableNow: Set<string>
  moves: ShopMove[]
  buffs: Buffs
  cost: number | null
  superShop: boolean
  /** Take a paid refresh's price off your Cost (negative: give it back). */
  onSpend: (amount: number, label: string) => void
  /** What keeping the Cost is worth on this floor (costsave.ts). */
  saveBar?: number
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Refreshes done at a floor's shop (saved as limbussite.refreshes.v1): paid ones, free ones used, and what each paid one cost. */
export type RefreshDone = { floor: number | null; n: number; kw?: number; freeNormal?: number; freeKeyword?: number;
  log?: { k: 'normal' | 'keyword'; p: number }[] }
export const REFRESH_KEY = 'limbussite.refreshes.v1'
/** How many refreshes, free ones included, were done at this floor's shop. */
export const refreshesHere = (d: RefreshDone, floor: number | null) =>
  d.floor === floor ? d.n + (d.kw ?? 0) + (d.freeNormal ?? 0) + (d.freeKeyword ?? 0) : 0

/** The same refresh advice the panel shows, for the overview's plan (Finley, 2026-12-19: one plan, not two opinions). */
export function useRefreshAdvice({ ctx, ranked, availableNow, moves, buffs, cost, superShop, saveBar }: Omit<Props, 'onSpend'>): RefreshAdvice {
  const [done] = usePersistentState<RefreshDone>(REFRESH_KEY, { floor: null, n: 0 })
  const here = done.floor === ctx.run.floor
  const paidDone = here ? done.n + (done.kw ?? 0) : 0
  const freeNormal = here ? done.freeNormal ?? 0 : 0
  const freeKeyword = here ? done.freeKeyword ?? 0 : 0
  return useMemo(() => refreshAdvice(ctx, ranked, availableNow, moves, { buffs, superShop, cost, paidDone, freeUsed: { normal: freeNormal, keyword: freeKeyword }, saveBar }),
    [ctx, ranked, availableNow, moves, buffs, superShop, cost, paidDone, freeNormal, freeKeyword, saveBar])
}

/** "2 free at each shop (Star of the Beginning): 1 left", with buttons to say you used one. */
function FreeUsed({ total, used, source, onChange }: { total: number; used: number; source: string; onChange: (n: number) => void }) {
  const left = Math.max(0, total - used)
  return (
    <span className="small free-line free-used">
      <span>{total} free at each shop ({source}): <b>{left ? `${left} left` : 'all used'}</b></span>
      <span className="free-used-btns">
        <button className="btn small-btn" disabled={!left} onClick={() => onChange(used + 1)}>Used one</button>
        {used > 0 && <button className="link-btn" onClick={() => onChange(used - 1)}>Undo</button>}
      </span>
    </span>
  )
}

function stepText(s: RefreshStep, keyword: string | null) {
  const what = s.kind === 'keyword' ? <>Keyword refresh{keyword ? <> (pick <b>{keyword}</b>)</> : null}</> : <>Refresh</>
  return <>{what}{s.free ? <span className="free-tag">free</span> : <span className="muted"> · {s.price} Cost</span>}</>
}

/** Kinds in a hunt's paid refreshes: "2 refreshes and 1 keyword refresh". */
function huntKinds(h: GiftHunt) {
  const n = h.paid.filter((x) => x.kind === 'normal').length
  const k = h.paid.length - n
  return [n ? `${n} refresh${n === 1 ? '' : 'es'}` : '', k ? `${k} keyword refresh${k === 1 ? '' : 'es'} picking ${h.gift.keyword}` : '']
    .filter(Boolean).join(' and ')
}

/** One gift: how far refreshing for it alone is worth going (Finley, 2026-11-24). */
function HuntRow({ h }: { h: GiftHunt }) {
  // No stopping point in reach: Cost isn't known and is worth little (see the hunt's `stop`).
  const chance = <>Each refresh: <b>{pct(h.normal)}</b> to show it{h.keyword !== null && h.keyword > h.normal ? <>, <b>{pct(h.keyword)}</b> with a keyword refresh picking {h.gift.keyword}</> : null}.</>
  const free = h.free ? `your ${h.free} free refresh${h.free === 1 ? '' : 'es'}` : ''
  const stop = h.stop ? (h.stopReason === 'cost'
    ? <>Then stop: another would leave too little Cost to buy it.</>
    : <>Past that, stop: the next {h.stop.kind === 'keyword' ? 'keyword refresh' : 'refresh'} ({h.stop.price} Cost) costs more than it's worth for this gift.</>) : null
  return (
    <li className="hunt">
      <div className="hunt-head"><GiftLabel gift={h.gift} icon={36} /> <span className="muted small">{h.price} Cost</span></div>
      <p className="small">
        {chance}{' '}
        {!h.stop
          ? <><b>Worth refreshing for until it shows up</b>, as long as you have the Cost: this late, Cost does little else for you.{h.keyword !== null && h.keyword > h.normal ? <> Use keyword refreshes picking {h.gift.keyword}.</> : null}</>
          : h.paid.length
          ? <>Worth up to <b>{h.paid.length} more paid refresh{h.paid.length === 1 ? '' : 'es'}</b> for it ({huntKinds(h)}{free ? `, after ${free}` : ''}): <b>{h.spent} Cost</b>, about <b>{pct(h.find)}</b> to find it. {stop}</>
          : free
            ? <>Only {free}: about <b>{pct(h.find)}</b> to find it. {stop}</>
            : <><b>Not worth a paid refresh</b> for it alone: {h.stopReason === 'cost' ? 'you\'d have too little Cost left to buy it' : <>the next one ({h.stop?.price} Cost) costs more than it's worth for this gift</>}.</>}
      </p>
    </li>
  )
}

/** How many gifts the hunt list shows before "Show all". */
const HUNTS_SHOWN = 4

/**
 * Shop refreshes on the overview (lib/shoprefresh.ts): both kinds, what each one's chances are for
 * this team, and how many to do before stopping.
 */
export function ShopRefresh({ ctx, ranked, availableNow, moves, buffs, cost, superShop, onSpend, saveBar }: Props) {
  // Paid refreshes done at this shop, per floor (the price goes up 15 each time), and free ones used.
  // n = paid normal refreshes, kw = paid keyword refreshes (Finley, 2026-11-23: count those too).
  // log: what each paid one cost, so taking one back refunds what was paid.
  const [done, setDone] = usePersistentState<RefreshDone>(REFRESH_KEY, { floor: null, n: 0 })
  const here = done.floor === ctx.run.floor
  const paid = { normal: here ? done.n : 0, keyword: here ? done.kw ?? 0 : 0 }
  const paidDone = paid.normal + paid.keyword
  const log = here ? done.log ?? [] : []
  // Refreshes done here, free ones included: each one raises the price of the next (Finley).
  const freeUsed = useMemo(() => ({ normal: here ? done.freeNormal ?? 0 : 0, keyword: here ? done.freeKeyword ?? 0 : 0 }),
    [here, done.freeNormal, done.freeKeyword])
  const setFreeUsed = (kind: 'normal' | 'keyword', n: number) => setDone({
    floor: ctx.run.floor, n: paid.normal, kw: paid.keyword, freeNormal: freeUsed.normal, freeKeyword: freeUsed.keyword, log,
    [kind === 'normal' ? 'freeNormal' : 'freeKeyword']: Math.max(0, n),
  })
  const prices = pricesFor(ctx)
  const price = (kind: 'normal' | 'keyword', paid: number) => refreshPrice(kind, paid, prices)
  const setPaid = (kind: 'normal' | 'keyword', n: number, nextLog: typeof log) => setDone({
    floor: ctx.run.floor, n: kind === 'normal' ? Math.max(0, n) : paid.normal, kw: kind === 'keyword' ? Math.max(0, n) : paid.keyword,
    freeNormal: freeUsed.normal, freeKeyword: freeUsed.keyword, log: nextLog,
  })
  // A paid refresh's price comes off your Cost; taking one back gives back what it cost.
  const addPaid = (kind: 'normal' | 'keyword') => {
    const p = price(kind, count)
    onSpend(p, kind === 'keyword' ? 'Keyword refresh' : 'Refresh')
    setPaid(kind, paid[kind] + 1, [...log, { k: kind, p }])
  }
  const removePaid = (kind: 'normal' | 'keyword') => {
    const at = log.map((x) => x.k).lastIndexOf(kind)
    const p = at >= 0 ? log[at].p : price(kind, count - 1)
    onSpend(-p, kind === 'keyword' ? 'Keyword refresh taken back' : 'Refresh taken back')
    setPaid(kind, paid[kind] - 1, at >= 0 ? log.filter((_, i) => i !== at) : log)
  }
  const a = useMemo(() => refreshAdvice(ctx, ranked, availableNow, moves, { buffs, superShop, cost, paidDone, freeUsed, saveBar }),
    [ctx, ranked, availableNow, moves, buffs, superShop, cost, paidDone, freeUsed, saveBar])
  const count = paidDone + Math.min(freeUsed.normal, a.freeTotal.normal) + Math.min(freeUsed.keyword, a.freeTotal.keyword)
  const freeFirst = (kind: 'normal' | 'keyword') => (kind === 'normal' ? a.free.normal : a.free.keyword) > 0
  const [showWanted, setShowWanted] = useState(false)
  const kw = a.keyword?.keyword ?? null
  const hard = ctx.run.difficulty !== 'normal'
  // The answer in one line, for the closed panel (Finley, 2026-12-19: the rest is detail, not overview).
  const free = a.steps.filter((x) => x.free).length
  const paidSteps = a.steps.filter((x) => !x.free)
  const paidMost = paidSteps.reduce((t, x) => t + x.price, 0)
  const verdict = !a.steps.length ? <><b>Don't refresh</b>: not worth the price here.</>
    : a.steps.every((x) => x.free) && a.steps.every((x) => x.gain <= 0) ? <>Buy what you want here first, then <b>use your {free} free refresh{free === 1 ? '' : 'es'}</b>.</>
      : <>Buy what you want here first, then <b>refresh up to {a.steps.length} time{a.steps.length === 1 ? '' : 's'}</b>
        {' '}({[free ? `${free} free` : '', paidSteps.length ? `${paidSteps.length} paid, up to ${paidMost} Cost` : ''].filter(Boolean).join(', ')})
        {' '}until a gift worth buying{a.normal.swapChance > 0 ? ' or a swap' : ''} shows up.</>
  return (
    <details className="panel shop-refresh">
      <summary className="shop-refresh-head">
        <span className="shop-refresh-title">Refreshing the shop</span>
        <span className="small">{verdict}</span>
        {hard && superShop && <span className="small muted">★ Super Shop</span>}
      </summary>
      <p className="muted small">
        The shop shows {a.slots} gifts out of the {a.pool} it can sell here. <b>{a.wanted.length}</b> of them
        {' '}beat {a.fallback > (saveBar ?? REFRESH.save) ? 'your best upgrade' : 'saving the Cost for a later floor'} for your team.
      </p>
      <div className="refresh-kinds">
        <div className="refresh-kind">
          <b>Refresh</b>
          <span className="small muted">{price('normal', count)} Cost{count ? '' : `, then +${price('normal', 1) - price('normal', 0)} each time`}{count ? ` (${count} refresh${count === 1 ? '' : 'es'} done here, free ones included)` : ''}. New gifts and a new Sinner for Skill Replacement.</span>
          <span className="small">Each one: <b>{pct(a.normal.giftChance)}</b> chance of a gift worth buying{a.normal.swapChance > 0 && <>, <b>{pct(a.normal.swapChance)}</b> of a swap worth making</>}.</span>
          {a.freeTotal.normal > 0 && <FreeUsed total={a.freeTotal.normal} used={freeUsed.normal} source="Star of the Beginning"
            onChange={(n) => setFreeUsed('normal', n)} />}
        </div>
        <div className="refresh-kind">
          <b>Keyword refresh</b>
          <span className="small muted">{price('keyword', count)} Cost{count ? '' : `, +${price('keyword', 1) - price('keyword', 0)} for every refresh before it`}. Pick a keyword: the new gifts lean toward it.</span>
          {a.keyword && a.keyword.weak
            ? <span className="small">Pick <b>{a.keyword.keyword}</b>: its gifts fit your team best, though none here beat saving the Cost{a.free.keyword > 0 ? '. Worth it with a free one' : ''}.</span>
            : a.keyword
              ? <span className="small">Pick <b>{a.keyword.keyword}</b>: about <b>{pct(a.keyword.giftChance)}</b> chance of a gift worth buying.</span>
              : <span className="small muted">No keyword has gifts worth refreshing for.</span>}
          {a.keyword && a.steps.length > 0 && !a.steps.some((x) => x.kind === 'keyword') && (
            <span className="small muted">Not in the plan: the cheaper refreshes find a gift worth buying for less Cost here.</span>
          )}
          {a.freeTotal.keyword > 0 && <FreeUsed total={a.freeTotal.keyword} used={freeUsed.keyword} source="Moon Star-shop"
            onChange={(n) => setFreeUsed('keyword', n)} />}
        </div>
      </div>

      {a.steps.length > 0 ? (
        <>
          {a.steps.every((x) => x.free) && a.steps.every((x) => x.gain <= 0)
            ? <p className="small"><b>Use your free refreshes</b>: they cost nothing, and the new gifts might include something. Don't pay for more: nothing the shop can sell here beats saving the Cost.</p>
            : <p className="small"><b>Refresh until one of those gifts (or a swap worth making) shows up</b>, in this order:</p>}
          {/* Finley, 2026-12-19: told to refresh for a Burn gift while Timekilling Time's gifts were still in the shop. */}
          <p className="small refresh-first"><b>Buy what you want from this shop first:</b> a refresh replaces every gift in it, so anything you leave behind is gone.</p>
          <ol className="refresh-steps small">
            {a.steps.map((s, i) => <li key={i}>{stepText(s, kw)}</li>)}
            {a.stop && <li className="muted">Then stop: {a.stopReason === 'cost'
              ? 'more would leave too little Cost to buy what turns up'
              : <>the next one ({a.stop.price} Cost) isn't worth what it costs</>}.</li>}
          </ol>
        </>
      ) : (
        <p className="small"><b>Don't refresh.</b> {a.wanted.length ? 'The odds of something better are too low for the price.' : 'Nothing the shop can roll beats what you can already do with the Cost.'}</p>
      )}
      {a.hunts.length > 0 && (() => {
        // Gifts worth paying to refresh for on their own get a row; the rest share one line.
        const worth = a.hunts.filter((h) => h.paid.length > 0)
        const rest = a.hunts.filter((h) => h.paid.length === 0)
        const odds = (xs: number[]) => {
          const lo = Math.min(...xs)
          const hi = Math.max(...xs)
          return Math.round(lo * 100) === Math.round(hi * 100) ? pct(lo) : `${pct(lo)} to ${pct(hi)}`
        }
        const kwOdds = rest.map((h) => h.keyword).filter((x): x is number => x !== null)
        const paidPlan = a.steps.some((x) => !x.free)
        return (
          <div className="refresh-hunts">
            <h4>Refreshing for one gift</h4>
            <p className="muted small">
              How far a gift is worth refreshing for on its own. Prices go up every refresh, so each gift has a point past which
              {' '}another refresh costs more than the gift is worth to your team.
            </p>
            {worth.length > 0 && (
              <>
                <ul className="refresh-hunt-list">
                  {(showWanted ? worth : worth.slice(0, HUNTS_SHOWN)).map((h) => <HuntRow key={h.gift.id} h={h} />)}
                </ul>
                {worth.length > HUNTS_SHOWN && (
                  <button className="link-btn small" onClick={() => setShowWanted(!showWanted)}>
                    {showWanted ? 'Show fewer' : `Show all ${worth.length}`}
                  </button>
                )}
              </>
            )}
            {rest.length > 0 && (
              <p className="small">
                <b>{worth.length ? 'Not worth paying to refresh for on their own' : 'No single gift is worth paying to refresh for on its own'}</b>
                {': '}{rest.slice(0, 4).map((h) => h.gift.name).join(', ')}{rest.length > 4 ? ` and ${rest.length - 4} more` : ''}.
                {' '}A refresh has about {odds(rest.map((h) => h.normal))} to show any one of them
                {kwOdds.length ? <> ({odds(kwOdds)} with a keyword refresh picking its keyword)</> : null}, which isn't enough for its price.
                {paidPlan && <> The refreshes above still pay off because any of the {a.wanted.length} gifts worth buying{a.normal.swapChance > 0 ? ', or a swap,' : ''} can turn up.</>}
              </p>
            )}
          </div>
        )
      })()}
      <div className="refresh-done small">
        <span className="refresh-done-title">Paid at this shop:</span>
        {(['normal', 'keyword'] as const).map((k) => (
          <span key={k} className="refresh-done-kind">
            {k === 'normal' ? 'Refreshes' : 'Keyword refreshes'} <b>{paid[k]}</b>
            <button className="btn small-btn" onClick={() => addPaid(k)} disabled={freeFirst(k)}
              title={freeFirst(k) ? `Your free ${k === 'keyword' ? 'keyword ' : ''}refreshes go first: mark them used above` : undefined}>
              + {k === 'normal' ? 'Refresh' : 'Keyword'} ({price(k, count)})</button>
            <button className="link-btn" onClick={() => removePaid(k)} disabled={!paid[k]}
              aria-label={`Take back a paid ${k === 'keyword' ? 'keyword ' : ''}refresh`}>Undo</button>
          </span>
        ))}
      </div>
      <p className="muted small">
        The game doesn't publish how strongly a keyword refresh leans, so this assumes about {pct(REFRESH.keywordShare)} of its gifts
        {' '}are the keyword you pick. Free refreshes are used first, and they raise the price of later ones like paid ones do.
      </p>
    </details>
  )
}
