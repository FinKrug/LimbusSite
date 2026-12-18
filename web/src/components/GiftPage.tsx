// A gift's own page, at /gifts/<id>/ (Finley, 2026-12-04): what it does, how good it is, where to get
// it and what it fuses into, with a link to the wiki for everything else. The site's own view of the
// gift, not a copy of the wiki's page.
import { useEffect, useMemo, useState } from 'react'
import { howToGet } from '../lib/acquire'
import type { GiftScore } from '../lib/scoring'
import { giftRankings, giftsFor, peekGiftRankings, valueLabel, type GiftRanking } from '../lib/rankings'
import { cameFromSite, giftLinkProps } from '../lib/route'
import { CORE_KEYWORDS, tierLabel, type Fusion, type GameData, type Gift, type ThemePack } from '../lib/types'
import { KeywordChip, Reasons, SinDot, TierBadge } from './bits'
import { GiftIcon } from './GiftIcon'
import { AcquireLines } from './HowToGet'
import { Spinner } from './SyncPanel'

const VERDICT_TEXT = { take: 'Take it', maybe: 'Maybe', skip: 'Skip' }
const SITE_TITLE = 'GesellschaftMD'
const LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/'

export interface GiftForTeam {
  score: GiftScore
  rank: number
  of: number
  verdict: { verdict: 'take' | 'maybe' | 'skip'; headline: string }
}

/** Link to a gift's page: icon, tier and name. */
export function GiftChip({ gift, owned }: { gift: Gift; owned?: boolean }) {
  return (
    <a className={`gift-chip${owned ? ' owned' : ''}`} {...giftLinkProps(gift.id)} title={owned ? 'You have this' : undefined}>
      <GiftIcon gift={gift} size={24} />
      <TierBadge tier={gift.tier} />
      <span>{gift.name}{owned ? ' ✓' : ''}</span>
    </a>
  )
}

export function GiftPage({ id, data, giftsById, packsForGift, owned, forTeam, hasTeam, onBack, onOpenTeam }: {
  id: string
  data: GameData
  giftsById: Map<string, Gift>
  packsForGift: Map<string, ThemePack[]>
  owned: Set<string>
  /** How it does for your team, if you have one set up. */
  forTeam: GiftForTeam | null
  hasTeam: boolean
  /** Back to the rankings (when the page was opened directly, not from inside the site). */
  onBack: () => void
  onOpenTeam: () => void
}) {
  const gift = giftsById.get(id)

  useEffect(() => {
    const before = document.title
    document.title = gift ? `${gift.name} · E.G.O gift · ${SITE_TITLE}` : `Gift not found · ${SITE_TITLE}`
    return () => { document.title = before }
  }, [gift])

  const back = () => (cameFromSite() ? history.back() : onBack())
  const backLink = <button className="link-btn gift-back" onClick={back}>← Rankings</button>

  if (!gift) {
    return (
      <div className="gift-page">
        {backLink}
        <section className="panel">
          <h2>Gift not found</h2>
          <p className="muted">There's no E.G.O gift called “{id}”. It may have been renamed on the wiki; try finding it in the rankings.</p>
        </section>
      </div>
    )
  }
  return (
    <GiftPageBody gift={gift} data={data} giftsById={giftsById} packsForGift={packsForGift} owned={owned}
      forTeam={forTeam} hasTeam={hasTeam} backLink={backLink} onOpenTeam={onOpenTeam} />
  )
}

function GiftPageBody({ gift, data, giftsById, packsForGift, owned, forTeam, hasTeam, backLink, onOpenTeam }: {
  gift: Gift
  data: GameData
  giftsById: Map<string, Gift>
  packsForGift: Map<string, ThemePack[]>
  owned: Set<string>
  forTeam: GiftForTeam | null
  hasTeam: boolean
  backLink: React.ReactNode
  onOpenTeam: () => void
}) {
  const madeFrom = useMemo(() => data.fusions.filter((f) => f.result === gift.id), [data, gift])
  const usedIn = useMemo(() => data.fusions.filter((f) => f.result !== gift.id
    && (f.ingredients.includes(gift.id) || f.any_of?.from.includes(gift.id))), [data, gift])
  const sets = useMemo(() => (data.combos ?? []).filter((c) => c.gifts.includes(gift.id)), [data, gift])
  // Fusion lines get their own section with links, so they're left out here.
  const where = useMemo(() => howToGet(gift, packsForGift, giftsById, owned, data.events ?? [], data.themePacks)
    .filter((l) => l.kind !== 'fusion'), [gift, packsForGift, giftsById, owned, data])
  const levels = gift.upgrades?.filter(Boolean) ?? []
  const isOwned = owned.has(gift.id)

  return (
    <article className="gift-page">
      {backLink}
      <header className="gift-head panel">
        <GiftIcon gift={gift} size={72} />
        <div className="gift-head-text">
          <h1>{gift.name}</h1>
          <p className="gift-head-meta">
            <TierBadge tier={gift.tier} /> <span className="muted">Tier {tierLabel(gift.tier)}</span>
            {gift.sin && <><SinDot sin={gift.sin} /> <span className="muted">{gift.sin[0].toUpperCase() + gift.sin.slice(1)}</span></>}
            <KeywordChip keyword={gift.keyword} />
            {gift.cost ? <span className="muted">{gift.cost} Cost in shops</span> : null}
            {gift.reward_only && <span className="tag">Reward only</span>}
            {madeFrom.length > 0 && <span className="tag">Fusion</span>}
            {isOwned && <span className="tag tag-owned">You have it this run</span>}
          </p>
        </div>
        {gift.wiki_url && (
          <a className="btn gift-wiki" href={gift.wiki_url} target="_blank" rel="noreferrer">Open on the wiki ↗</a>
        )}
      </header>

      <section className="panel">
        <h2>What it does</h2>
        <p className="gift-effect">{gift.effect}</p>
        {levels.length > 0 && (
          <dl className="gift-levels">
            {levels.map((t, k) => (
              <div key={k}>
                <dt>{'+'.repeat(k + 1)}</dt>
                <dd className="gift-effect">{t}</dd>
              </div>
            ))}
          </dl>
        )}
        {levels.length > 0 && <p className="muted small">+ and ++ are its enhanced levels (upgraded in a shop for Cost).</p>}
      </section>

      <ForYourTeam forTeam={forTeam} hasTeam={hasTeam} onOpenTeam={onOpenTeam} />
      <HowGood gift={gift} data={data} />

      <section className="panel">
        <h2>Where to get it</h2>
        {where.length ? <AcquireLines lines={where} /> : madeFrom.length ? <p className="muted">Only by fusing it (below).</p>
          : <p className="muted">No source is listed on the wiki.</p>}
      </section>

      {(madeFrom.length > 0 || usedIn.length > 0) && (
        <section className="panel">
          <h2>Fusion</h2>
          {madeFrom.length > 0 && (
            <>
              <h3>Made from</h3>
              <ul className="gift-recipes">
                {madeFrom.map((f, k) => <li key={k}><Recipe fusion={f} giftsById={giftsById} owned={owned} /></li>)}
              </ul>
            </>
          )}
          {usedIn.length > 0 && (
            <>
              <h3>Fuses into</h3>
              <ul className="gift-recipes">
                {usedIn.map((f, k) => {
                  const result = giftsById.get(f.result)
                  return (
                    <li key={k}>
                      {result ? <GiftChip gift={result} owned={owned.has(result.id)} /> : f.result}
                      <span className="muted small"> from </span>
                      <Recipe fusion={f} giftsById={giftsById} owned={owned} skip={gift.id} />
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          <p className="muted small">Fusing needs a shop; recipes with more than 3 gifts need a Super Shop.</p>
        </section>
      )}

      {sets.length > 0 && (
        <section className="panel">
          <h2>Gift sets</h2>
          <ul className="gift-sets">
            {sets.map((c) => (
              <li key={c.id}>
                <b>{c.name}</b>{c.any_team && <span className="tag">Any team</span>}
                <p className="small">{c.why}</p>
                <div className="gift-chips">
                  {c.gifts.filter((g) => g !== gift.id).map((g) => giftsById.get(g)).filter((g): g is Gift => !!g)
                    .map((g) => <GiftChip key={g.id} gift={g} owned={owned.has(g.id)} />)}
                </div>
                {c.note && <p className="muted small">{c.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="muted small gift-credit">
        Effect text and sources from the <a href={gift.wiki_url || 'https://limbuscompany.wiki.gg/'} target="_blank" rel="noreferrer">Limbus Company Wiki</a>,
        {' '}under <a href={LICENSE} target="_blank" rel="noreferrer">CC BY-SA 4.0</a> (reformatted for this site). Ratings and advice are GesellschaftMD's own.
      </p>
    </article>
  )
}

/** One recipe: its gifts as links (`skip` = the gift whose page this is). */
function Recipe({ fusion, giftsById, owned, skip }: { fusion: Fusion; giftsById: Map<string, Gift>; owned: Set<string>; skip?: string }) {
  const fixed = fusion.ingredients.filter((i) => i !== skip)
  const any = fusion.any_of
  return (
    <span className="gift-chips">
      {fixed.map((i) => {
        const g = giftsById.get(i)
        return g ? <GiftChip key={i} gift={g} owned={owned.has(i)} /> : <span key={i}>{i}</span>
      })}
      {skip && fixed.length === 0 && !any && <span className="muted small">this gift alone</span>}
      {any && (
        <span className="gift-any">
          <span className="muted small">{fixed.length ? '+ ' : ''}any {any.count} of:</span>
          {any.from.filter((i) => i !== skip).map((i) => {
            const g = giftsById.get(i)
            return g ? <GiftChip key={i} gift={g} owned={owned.has(i)} /> : <span key={i}>{i}</span>
          })}
        </span>
      )}
      {fusion.super_shop && <span className="tag">Super Shop</span>}
    </span>
  )
}

function ForYourTeam({ forTeam, hasTeam, onOpenTeam }: { forTeam: GiftForTeam | null; hasTeam: boolean; onOpenTeam: () => void }) {
  if (!hasTeam || !forTeam) {
    return (
      <section className="panel">
        <h2>For your team</h2>
        <p className="muted">
          Pick your team and this shows whether to take it, and why.{' '}
          <button className="link-btn accent" onClick={onOpenTeam}>Set up my team →</button>
        </p>
      </section>
    )
  }
  const { score, verdict } = forTeam
  return (
    <section className="panel">
      <h2>For your team</h2>
      <p className="gift-verdict">
        <span className={`verdict verdict-${verdict.verdict === 'take' ? 'go' : verdict.verdict}`}>{VERDICT_TEXT[verdict.verdict]}</span> {verdict.headline}
      </p>
      <Reasons reasons={score.reasons} max={4} />
    </section>
  )
}

/** Its place in the rankings: overall, for each keyword's team, and for any team. */
function HowGood({ gift, data }: { gift: Gift; data: GameData }) {
  const [list, setList] = useState<GiftRanking[] | null>(() => peekGiftRankings(data))
  useEffect(() => {
    if (list) return
    // Seven keyword teams' worth of scoring: let the page draw first.
    const t = setTimeout(() => setList(giftRankings(data)), 30)
    return () => clearTimeout(t)
  }, [data, list])

  const row = list?.find((r) => r.gift.id === gift.id)
  const place = list && row ? list.indexOf(row) + 1 : null
  const anyPlace = useMemo(() => (list && row ? giftsFor(list, 'any').indexOf(row) + 1 : null), [list, row])

  return (
    <section className="panel">
      <h2>How good it is</h2>
      {!list ? <p className="muted"><Spinner /> Scoring every gift for seven teams…</p>
        : !row ? <p className="muted">Not ranked: it isn't offered in normal Mirror Dungeon runs.</p>
          : (
            <>
              <p className="gift-rank-line">
                <span className={`rank-value ${valueLabel(row.overall).cls}`}>{valueLabel(row.overall).text}</span>
                {' '}#{place} of {list.length} overall
                {anyPlace ? <span className="muted"> · #{anyPlace} for any team</span> : null}
              </p>
              <ul className="gift-kw-bars" aria-label="Value for a team built around each keyword">
                {CORE_KEYWORDS.map((k) => {
                  const v = row.byKeyword[k]
                  return (
                    <li key={k}>
                      <KeywordChip keyword={k} />
                      <span className="gift-kw-track"><span className="gift-kw-fill" style={{ width: `${Math.round(Math.min(1, v) * 100)}%` }} /></span>
                      <span className="small muted">{valueLabel(v).text}</span>
                    </li>
                  )
                })}
              </ul>
              {/* Only reasons about the gift itself, as on the rankings page. */}
              <Reasons reasons={row.reasons.filter((r) => !/\byour\b/i.test(r.text))} max={4} />
              <p className="muted small">For a Hard run with a team built around each status keyword. A full bar means as good as that team's top picks.</p>
            </>
          )}
    </section>
  )
}
