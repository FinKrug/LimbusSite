import { Fragment, useEffect, useMemo, useState } from 'react'
import { shortName } from '../lib/format'
import type { ArtVariant } from '../lib/images'
import type { Ego } from '../lib/ego'
import { ANY_TEAM_MIN, getNextPicks, giftRankings, giftsFor, peekGiftRankings, valueLabel, rankEgosOverall, rankIdentitiesOverall, type GiftRanking } from '../lib/rankings'
import { giftLinkProps } from '../lib/route'
import { clashLabel } from '../lib/strength'
import { CORE_KEYWORDS, SINNERS, type CoreKeyword, type GameData, type Sinner } from '../lib/types'
import { KeywordChip, TierBadge } from './bits'
import { GiftIcon } from './GiftIcon'
import { Spinner } from './SyncPanel'
import { EGO_ART, EgoArt } from './MyEgoTab'
import { Portrait } from './Portrait'

export type RankingsView = 'gifts' | 'identities' | 'egos'

/** Rankings: the best E.G.O gifts and identities for Mirror Dungeon, whatever you own. */
export function RankingsPage({ view, data, ownedIdentities, hasMarked, ownedEgos, art, onOpenMyIdentities }: {
  view: RankingsView
  data: GameData
  /** Identities you own (base ones included). */
  ownedIdentities: ReadonlySet<string>
  /** You've marked any identities (otherwise "get next" can't be personal). */
  hasMarked: boolean
  /** E.G.O you own (starting ones included), or null when you haven't marked any. */
  ownedEgos: ReadonlySet<string> | null
  art: ArtVariant
  onOpenMyIdentities: () => void
}) {
  if (view === 'egos') return <BestEgos egos={data.egos ?? []} owned={ownedEgos} />
  return view === 'gifts'
    ? <BestGifts data={data} />
    : <BestIdentities data={data} owned={ownedIdentities} hasMarked={hasMarked} art={art} onOpenMyIdentities={onOpenMyIdentities} />
}

type GiftFilter = 'all' | 'any' | CoreKeyword

function BestGifts({ data }: { data: GameData }) {
  const [list, setList] = useState<GiftRanking[] | null>(() => peekGiftRankings(data))
  const [filter, setFilter] = useState<GiftFilter>('all')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(30)
  useEffect(() => {
    if (list) return
    // Seven keyword teams' worth of scoring: let the page draw first.
    const t = setTimeout(() => setList(giftRankings(data)), 30)
    return () => clearTimeout(t)
  }, [data, list])

  // A gift's place in the list for the teams picked, kept when you search (Finley, 2026-11-15).
  const full = useMemo(() => (list ? giftsFor(list, filter) : []), [list, filter])
  const place = useMemo(() => new Map(full.map((g, i) => [g.gift.id, i + 1])), [full])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return full.filter((g) => !q || g.gift.name.toLowerCase().includes(q))
  }, [full, query])
  const giftsFiltered = rows.length < full.length
  const recipes = useMemo(() => {
    const names = new Map(data.gifts.map((g) => [g.id, g.name]))
    return new Map(data.fusions.map((f) => [f.result, f.ingredients.map((i) => names.get(i) ?? i).join(' + ')]))
  }, [data])
  const valueOf = (g: GiftRanking) => (filter === 'all' ? g.overall : filter === 'any' ? g.anyTeam : g.byKeyword[filter])

  return (
    <div className="rankings">
      <p className="muted rankings-intro">
        The best E.G.O gifts for a Hard Mirror Dungeon run, fusions included. Each gift is judged for the kind of team it suits
        best (a team built around its status keyword, with no particular identities), by how much it does for that team.
        For what to take in your own run, use the Shop in the run.
      </p>
      <div className="rankings-tools" data-tour="gift-filters">
        <div className="chips-row" role="group" aria-label="Which teams">
          <button className={`chip-btn${filter === 'all' ? ' on' : ''}`} aria-pressed={filter === 'all'} title="Ranked for the team each gift suits best" onClick={() => { setFilter('all'); setShown(30) }}>All</button>
          <button className={`chip-btn${filter === 'any' ? ' on' : ''}`} aria-pressed={filter === 'any'} title="Gifts that help every kind of team" onClick={() => { setFilter('any'); setShown(30) }}>Any team</button>
          {CORE_KEYWORDS.map((k) => (
            <button key={k} className={`chip-btn${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => { setFilter(k); setShown(30) }}>{k}</button>
          ))}
        </div>
        <input type="search" placeholder="Find a gift…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find a gift" />
      </div>
      {/* What the filters mean (Finley, 2026-11-17: "All" vs "Any team" wasn't obvious). */}
      <dl className="rank-key" aria-label="What the filters mean">
        <div className={filter === 'all' ? 'on' : undefined}>
          <dt>All</dt>
          <dd>How good a gift can get: ranked for the team it suits <b>best</b>. A top Bleed gift ranks high here even though a Burn team can't use it.</dd>
        </div>
        <div className={filter === 'any' ? 'on' : undefined}>
          <dt>Any team</dt>
          <dd>Gifts that help <b>whatever you bring</b>: ranked for the team they suit <b>worst</b>. The ones above the line stay useful for every keyword.</dd>
        </div>
        <div className={filter !== 'all' && filter !== 'any' ? 'on' : undefined}>
          <dt>{filter !== 'all' && filter !== 'any' ? filter : 'A keyword'}</dt>
          <dd>The best gifts for a team built around {filter !== 'all' && filter !== 'any' ? filter : 'that keyword'}.</dd>
        </div>
      </dl>
      {!list && <p className="muted rankings-loading"><Spinner /> Scoring every gift for seven teams…</p>}
      <ol className="rank-list" key={filter}>
        {rows.slice(0, shown).map((g, k, all) => {
          const v = valueLabel(valueOf(g))
          // Any team: a line where gifts stop being useful for every kind of team.
          const line = filter === 'any' && g.anyTeam < ANY_TEAM_MIN && k > 0 && all[k - 1].anyTeam >= ANY_TEAM_MIN
          // Only reasons about the gift itself: the stand-in team's makeup ("7/7 of your team use Poise")
          // says nothing here.
          const general = g.reasons.filter((r) => !/\byour\b/i.test(r.text))
          const reason = (general.find((r) => r.kind === 'good') ?? general[0])?.text
          const recipe = recipes.get(g.gift.id)
          return (
            <Fragment key={g.gift.id}>
            {line && (
              <li className="rank-line" role="separator">
                Below here: at least one kind of team gets little from these, so they depend on what you bring.
              </li>
            )}
            <li className="rank-row">
              <RankN n={place.get(g.gift.id) ?? k + 1} of={full.length} filtered={giftsFiltered} />
              <GiftIcon gift={g.gift} size={40} />
              <span className="rank-main">
                <span className="rank-title">
                  <TierBadge tier={g.gift.tier} /> <a className="rank-name" {...giftLinkProps(g.gift.id)} title="Details: what it does, where to get it, what it fuses into"><b>{g.gift.name}</b></a> <KeywordChip keyword={g.gift.keyword} />
                  {g.gift.reward_only && <span className="tag" title="Only from clearing a pack or a hidden boss, never in shops">Reward only</span>}
                  {recipe && <span className="tag" title={`Fused from ${recipe}`}>Fusion</span>}
                  {g.gift.wiki_url && <a className="rank-wiki small" href={g.gift.wiki_url} target="_blank" rel="noreferrer" title="Open on the Limbus Company Wiki">Wiki ↗</a>}
                </span>
                {reason && <span className="rank-why muted small">{reason}</span>}
              </span>
              <span className="rank-side">
                <span className={`rank-value ${v.cls}`}>{v.text}</span>
                <span className="rank-for small muted">
                  {g.anyTeam >= ANY_TEAM_MIN ? 'Any team' : g.bestFor.length ? `Best for ${g.bestFor.slice(0, 3).join(', ')}` : ''}
                </span>
              </span>
            </li>
            </Fragment>
          )
        })}
      </ol>
      {rows.length > shown && <button className="btn" onClick={() => setShown(shown + 40)}>Show {Math.min(40, rows.length - shown)} more</button>}
      {list && rows.length === 0 && <p className="muted">No gifts match.</p>}
    </div>
  )
}

type OwnFilter = 'all' | 'owned' | 'missing'

function BestIdentities({ data, owned, hasMarked, art, onOpenMyIdentities }: {
  data: GameData; owned: ReadonlySet<string>; hasMarked: boolean; art: ArtVariant; onOpenMyIdentities: () => void
}) {
  const [sinner, setSinner] = useState<Sinner | ''>('')
  const [keyword, setKeyword] = useState<CoreKeyword | ''>('')
  const [own, setOwn] = useState<OwnFilter>('all')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(40)
  const ranked = useMemo(() => rankIdentitiesOverall(data.identities), [data])
  const q = query.trim().toLowerCase()
  const picks = useMemo(() => (hasMarked ? getNextPicks(data, owned) : []), [data, owned, hasMarked])
  const rows = ranked.filter((r) => (!q || `${r.identity.name} ${r.identity.sinner} ${r.identity.traits.join(' ')}`.toLowerCase().includes(q))
    && (!sinner || r.identity.sinner === sinner)
    && (!keyword || r.identity.keywords.includes(keyword))
    && (own === 'all' || (own === 'owned') === owned.has(r.identity.id)))
  // Each identity's place among all of them, kept when you search or filter (Finley, 2026-11-15).
  const place = useMemo(() => new Map(ranked.map((r, i) => [r.identity.id, i + 1])), [ranked])

  return (
    <div className="rankings">
      <section className="panel getnext" data-tour="get-next">
        <h2>Worth getting next</h2>
        {!hasMarked ? (
          <p className="muted">
            Mark the identities you own and this shows the ones that would most improve the teams you can build.{' '}
            <button className="link-btn accent" onClick={onOpenMyIdentities}>Mark my identities →</button>
          </p>
        ) : picks.length === 0 ? (
          <p className="muted">Your teams already have the strongest picks for every keyword. Nice collection, Manager.</p>
        ) : (
          <>
            <p className="muted small">For each status keyword, the best team you can build from what you own, compared with the best team overall.</p>
            <ul className="getnext-list">
              {picks.map((p) => (
                <li key={p.identity.id} className="getnext-card">
                  <Portrait identity={p.identity} kind="profile" variant={art} />
                  <span className="getnext-text">
                    <b>{shortName(p.identity)}</b> <span className="muted">{p.identity.sinner}</span>
                    <span className="small">
                      For your <KeywordChip keyword={p.keyword} /> team{p.alsoFor.length ? <> (also {p.alsoFor.join(', ')})</> : null}:
                      {' '}replaces {shortName(p.replaces)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <p className="muted rankings-intro">
        Every identity ranked for Mirror Dungeon: the Prydwen and Great Limbus Library tier lists combined, with a bonus for status
        specialists (MD's keyword gifts multiply status damage) and how well each one wins clashes.
      </p>
      <div className="rankings-tools">
        <input type="search" placeholder="Find an identity or affiliation…" value={query}
          onChange={(e) => { setQuery(e.target.value); setShown(40) }} aria-label="Find an identity" />
        <select value={sinner} onChange={(e) => { setSinner(e.target.value as Sinner | ''); setShown(40) }} aria-label="Sinner">
          <option value="">All sinners</option>
          {SINNERS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={keyword} onChange={(e) => { setKeyword(e.target.value as CoreKeyword | ''); setShown(40) }} aria-label="Keyword">
          <option value="">Any keyword</option>
          {CORE_KEYWORDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <div className="chips-row" role="group" aria-label="Owned">
          {(['all', 'owned', 'missing'] as OwnFilter[]).map((o) => (
            <button key={o} className={`chip-btn${own === o ? ' on' : ''}`} aria-pressed={own === o} onClick={() => { setOwn(o); setShown(40) }}>
              {o === 'all' ? 'All' : o === 'owned' ? 'Owned' : 'Not owned'}
            </button>
          ))}
        </div>
      </div>
      <ol className="rank-list">
        {rows.slice(0, shown).map((r, k) => {
          const clash = clashLabel(r.identity)
          return (
            <li key={r.identity.id} className={`rank-row${owned.has(r.identity.id) ? ' owned' : ''}`}>
              <RankN n={place.get(r.identity.id) ?? k + 1} of={ranked.length} filtered={rows.length < ranked.length} />
              <Portrait identity={r.identity} kind="profile" variant={art} />
              <span className="rank-main">
                <span className="rank-title">
                  <b>{shortName(r.identity)}</b> <span className="muted">{r.identity.sinner}</span>
                  {r.identity.keywords.map((kw) => <KeywordChip key={kw} keyword={kw} />)}
                </span>
                <span className="rank-why small muted">
                  {[r.role, clash?.text, owned.has(r.identity.id) ? '✓ You own it' : null].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="rank-side">
                <span className={`rank-tier t-${(r.tier ?? 'none').replace('+', 'p').toLowerCase()}`}>{r.tier ?? '–'}</span>
              </span>
            </li>
          )
        })}
      </ol>
      {rows.length > shown && <button className="btn" onClick={() => setShown(shown + 40)}>Show {Math.min(40, rows.length - shown)} more</button>}
      {rows.length === 0 && <p className="muted">No identities match.</p>}
    </div>
  )
}

const EGO_GRADES = ['ZAYIN', 'TETH', 'HE', 'WAW', 'ALEPH'] as const

function egoLabel(v: number): { text: string; cls: string } {
  if (v >= 0.85) return { text: 'Top pick', cls: 'v-top' }
  if (v >= 0.7) return { text: 'Strong', cls: 'v-strong' }
  if (v >= 0.55) return { text: 'Good', cls: 'v-good' }
  return { text: 'Situational', cls: 'v-sit' }
}

/** E.G.O ranked for Mirror Dungeon, for any team (rankEgosOverall). */
function BestEgos({ egos, owned }: { egos: Ego[]; owned: ReadonlySet<string> | null }) {
  const [grade, setGrade] = useState<Ego['grade'] | ''>('')
  const [sinner, setSinner] = useState<Sinner | ''>('')
  const [keyword, setKeyword] = useState<CoreKeyword | ''>('')
  const [own, setOwn] = useState<OwnFilter>('all')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(40)
  const ranked = useMemo(() => rankEgosOverall(egos), [egos])
  const q = query.trim().toLowerCase()
  const rows = ranked.filter((r) => (!q || `${r.ego.name} ${r.ego.sinner}`.toLowerCase().includes(q))
    && (!grade || r.ego.grade === grade)
    && (!sinner || r.ego.sinner === sinner)
    && (!keyword || r.keywords.includes(keyword))
    && (own === 'all' || !owned || (own === 'owned') === owned.has(r.ego.id)))
  const place = useMemo(() => new Map(ranked.map((r, i) => [r.ego.id, i + 1])), [ranked])

  return (
    <div className="rankings">
      <p className="muted rankings-intro">
        Every E.G.O ranked for Mirror Dungeon, for any team. There's no community E.G.O tier list to lean on, so this is the site's
        own rule of thumb: how hard one use hits (power and coins) and the status keywords it inflicts, against its cost, since a cheap
        E.G.O comes out far more often in a run. Expensive WAW and ALEPH E.G.O rank lower for that reason; filter by grade to compare
        like with like. Which E.G.O suits <i>your</i> team is on Team &amp; lineups.
      </p>
      <div className="rankings-tools">
        <input type="search" placeholder="Find an E.G.O…" value={query} onChange={(e) => { setQuery(e.target.value); setShown(40) }} aria-label="Find an E.G.O" />
        <div className="chips-row" role="group" aria-label="Grade">
          <button className={`chip-btn${grade === '' ? ' on' : ''}`} aria-pressed={grade === ''} onClick={() => { setGrade(''); setShown(40) }}>All grades</button>
          {EGO_GRADES.filter((g) => egos.some((e) => e.grade === g)).map((g) => (
            <button key={g} className={`chip-btn${grade === g ? ' on' : ''}`} aria-pressed={grade === g} onClick={() => { setGrade(g); setShown(40) }}>{g}</button>
          ))}
        </div>
        <select value={sinner} onChange={(e) => { setSinner(e.target.value as Sinner | ''); setShown(40) }} aria-label="Sinner">
          <option value="">All sinners</option>
          {SINNERS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={keyword} onChange={(e) => { setKeyword(e.target.value as CoreKeyword | ''); setShown(40) }} aria-label="Keyword">
          <option value="">Any keyword</option>
          {CORE_KEYWORDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        {owned && (
          <div className="chips-row" role="group" aria-label="Owned">
            {(['all', 'owned', 'missing'] as OwnFilter[]).map((o) => (
              <button key={o} className={`chip-btn${own === o ? ' on' : ''}`} aria-pressed={own === o} onClick={() => { setOwn(o); setShown(40) }}>
                {o === 'all' ? 'All' : o === 'owned' ? 'Owned' : 'Not owned'}
              </button>
            ))}
          </div>
        )}
      </div>
      <ol className="rank-list">
        {rows.slice(0, shown).map((r, k) => {
          const v = egoLabel(r.score)
          const mine = owned?.has(r.ego.id)
          return (
            <li key={r.ego.id} className={`rank-row${mine ? ' owned' : ''}`}>
              <RankN n={place.get(r.ego.id) ?? k + 1} of={ranked.length} filtered={rows.length < ranked.length} />
              <span className="rank-ego-art"><EgoArt file={EGO_ART.get(r.ego.id)} name={r.ego.name} /></span>
              <span className="rank-main">
                <span className="rank-title">
                  <span className={`myego-grade g-${r.ego.grade.toLowerCase()}`}>{r.ego.grade}</span>
                  <b>{r.ego.name}</b> <span className="muted">{r.ego.sinner}</span>
                  {r.keywords.map((kw) => <KeywordChip key={kw} keyword={kw} />)}
                </span>
                <span className="rank-why small muted">
                  {[`${r.cost}${r.estimated ? '?' : ''} resources per use`, r.ego.skill?.coins ? `${r.ego.skill.coins} coin${r.ego.skill.coins > 1 ? 's' : ''}` : null,
                    r.ego.sanity ? `${r.ego.sanity} SP` : null, mine ? '✓ You own it' : null].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="rank-side"><span className={`rank-value ${v.cls}`}>{v.text}</span></span>
            </li>
          )
        })}
      </ol>
      {rows.length > shown && <button className="btn" onClick={() => setShown(shown + 40)}>Show {Math.min(40, rows.length - shown)} more</button>}
      {rows.length === 0 && <p className="muted">No E.G.O match.</p>}
    </div>
  )
}

/** A row's place in the whole ranking: with a search or filter on, "of 195" says it's the overall place. */
function RankN({ n, of, filtered }: { n: number; of: number; filtered: boolean }) {
  return (
    <span className={`rank-n${n <= 3 ? ' top3' : ''}`} title={`#${n} of ${of}`}>
      {n}{filtered && <small className="rank-of">of {of}</small>}
    </span>
  )
}
