import { useEffect, useMemo, useState } from 'react'
import { shortName } from '../lib/format'
import type { ArtVariant } from '../lib/images'
import type { LineupInfo, LineupSuggestion } from '../lib/ordering'
import { clashLabel, identityTier } from '../lib/strength'
import { type Focus, focusKey, parseFocus, traitOptions } from '../lib/teambuilder'
import { CORE_KEYWORDS, SINNERS, type CoreKeyword, type Gift, type Identity, type Sin, type Sinner } from '../lib/types'
import { KeywordChip } from './bits'
import { EgoLoadoutPanel } from './EgoLoadout'
import type { BattleProfile, Ego, EgoLoadout } from '../lib/ego'
import { Portrait } from './Portrait'

const SIN_ORDER: Sin[] = ['wrath', 'lust', 'sloth', 'gluttony', 'gloom', 'pride', 'envy']

interface Props {
  identities: Identity[]
  equipped: Record<Sinner, Identity>
  selection: Sinner[]
  deployed: number
  art: ArtVariant
  suggestions: LineupSuggestion[]
  info: LineupInfo[]
  dismissedCount: number
  onToggle: (s: Sinner) => void
  onEquip: (s: Sinner, id: string) => void
  onClear: () => void
  onSelectAll: () => void
  onDeployedChange: (n: number) => void
  onApply: (s: LineupSuggestion) => void
  onDismiss: (s: LineupSuggestion) => void
  onRestoreDismissed: () => void
  onBuild: (focus: Focus, ownedOnly: boolean) => void
  onArtChange: (art: ArtVariant) => void
  egos: Ego[]
  loadout: EgoLoadout
  onLoadoutChange: (l: EgoLoadout) => void
  battle: BattleProfile
  /** All gifts and the ones you own (for E.G.O resource gift notes). */
  gifts: Gift[]
  owned: Set<string>
  /** Identities you own (Tools > My identities), base ones included. */
  ownedCount: number
  onOpenMyIdentities: () => void
  /** Identities you own (base ones included), or null when you haven't marked any. */
  ownedIdentities: ReadonlySet<string> | null
  /** E.G.O you own (starting ones included), or null when you haven't marked any. */
  ownedEgos: ReadonlySet<string> | null
  /** The best keyword teams you can build from what you own, best first. */
  ownedTeams: { keyword: CoreKeyword; score: number; filled: number }[]
  onBuildOwned: (focus: Focus) => void
}

/**
 * The formation screen: every sinner's current identity as a card. Click a card
 * to add it to the lineup (it gets the next number, like in game) or to take it
 * out; ⇄ swaps the identity. Suggestions for the order appear on the side;
 * nothing moves unless you press Move.
 */
export function TeamTab(props: Props) {
  const { identities, equipped, selection, deployed, art, suggestions, onToggle, onClear, onSelectAll, onDeployedChange } = props
  const [picking, setPicking] = useState<Sinner | null>(null)
  const deployedIds = useMemo(() => selection.slice(0, deployed).map((s) => equipped[s]), [selection, deployed, equipped])
  const suggestedFor = new Map(suggestions.map((s) => [s.sinner, s]))

  const sinCounts = useMemo(() => {
    const counts = Object.fromEntries(SIN_ORDER.map((s) => [s, 0])) as Record<Sin, number>
    for (const i of deployedIds) for (const a of i.affinities) counts[a]++
    return counts
  }, [deployedIds])
  const keywordCounts = CORE_KEYWORDS
    .map((k) => ({ k, n: deployedIds.filter((i) => i.keywords.includes(k)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)

  return (
    <div className="formation">
      <div className="formation-main">
        <div className="formation-toolbar">
          <div className="formation-controls">
            <span className="participants-inline" title="Sinners in your lineup (deployed + backups)">
              <strong>{selection.length}</strong>/12
            </span>
            <label className="deployed-pick">
              Deployed
              <select value={deployed} onChange={(e) => onDeployedChange(Number(e.target.value))} aria-label="Deployed sinners">
                {[5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button className="btn small-btn" onClick={onClear} disabled={!selection.length}
              title="Take everyone out of the lineup (identities stay equipped)">⟲ Clear order</button>
            <button className="btn small-btn" onClick={onSelectAll} disabled={selection.length === 12}
              title="Add everyone not in the lineup yet, after the ones you picked">Select all</button>
            <BuildControl identities={identities} onBuild={props.onBuild} canOwned={!!props.ownedIdentities} onOpenMyIdentities={props.onOpenMyIdentities} />
          </div>
          <div className="seg" role="group" aria-label="Card art">
            <button className={art === 'uptie' ? 'seg-btn on' : 'seg-btn'} aria-pressed={art === 'uptie'} onClick={() => props.onArtChange('uptie')}
              title="The art identities get at Uptie III (threadspinning). Used on every tab.">Threadspun</button>
            <button className={art === 'base' ? 'seg-btn on' : 'seg-btn'} aria-pressed={art === 'base'} onClick={() => props.onArtChange('base')}
              title="The art identities have before Uptie III. Used on every tab.">Base art</button>
          </div>
        </div>
        <p className="muted small formation-tip">
          Click identities in the order you want them deployed, like in game. Swap changes an identity.{' '}
          <button className="link-btn accent" onClick={props.onOpenMyIdentities}>
            My identities ({props.ownedCount}/{identities.length} owned) →
          </button>
        </p>
        <ol className="card-grid" aria-label="Sinners" data-tour="team-grid">
          {SINNERS.map((s) => {
            const i = equipped[s]
            const k = selection.indexOf(s)
            const sug = suggestedFor.get(s)
            return (
              <li key={s}>
                <IdentityCard identity={i} slot={k} isDeployed={k >= 0 && k < deployed} art={art}
                  suggestion={sug ? `→ #${sug.to + 1}` : undefined}
                  onToggle={() => onToggle(s)} onSwap={() => setPicking(s)} />
              </li>
            )
          })}
        </ol>
        <EgoLoadoutPanel egos={props.egos} loadout={props.loadout} onChange={props.onLoadoutChange}
          selection={selection} deployed={deployed} members={deployedIds} battle={props.battle}
          gifts={props.gifts} owned={props.owned} ownedEgos={props.ownedEgos} />
      </div>

      <aside className="formation-side">
        <SuggestionBox {...props} />
        <OwnedTeamsBox {...props} />

        <section className="side-box">
          <h3>Affinities <span className="muted small">(deployed)</span></h3>
          <ul className="affinity-list">
            {SIN_ORDER.map((sin) => (
              <li key={sin} className={sinCounts[sin] ? '' : 'none'}>
                <span className={`sin sin-${sin}`} aria-hidden="true" />
                <span className="affinity-name">{sin[0].toUpperCase() + sin.slice(1)}</span>
                <span className="affinity-count">×{sinCounts[sin]}</span>
              </li>
            ))}
          </ul>
          {keywordCounts.length > 0 && (
            <p className="side-keywords">
              {keywordCounts.map(({ k, n }) => <span key={k}><KeywordChip keyword={k} /> {n}</span>)}
            </p>
          )}
        </section>
      </aside>

      {picking && (
        <IdentityPicker sinner={picking} identities={identities.filter((i) => i.sinner === picking)}
          current={equipped[picking]} art={art} owned={props.ownedIdentities}
          onPick={(id) => { props.onEquip(picking, id); setPicking(null) }} onClose={() => setPicking(null)} />
      )}
    </div>
  )
}

function SuggestionBox({ suggestions, info, dismissedCount, onApply, onDismiss, onRestoreDismissed, selection }: Props) {
  return (
    <section className="side-box suggestions" aria-live="polite">
      <h3>Lineup suggestions {suggestions.length > 0 && <span className="badge">{suggestions.length}</span>}</h3>
      {!selection.length ? (
        <p className="hint small">Pick your team to get suggestions for its order.</p>
      ) : suggestions.length === 0 ? (
        <p className="hint small">
          Nothing to change right now. Suggestions appear as you pick up gifts for certain slots, or when an
          identity's skills care about where it or its allies sit.
        </p>
      ) : (
        <ul className="suggestion-list">
          {suggestions.map((s) => (
            <li key={s.id} className={`suggestion suggestion-${s.source}`}>
              <div className="suggestion-title">{s.title}</div>
              <p className="suggestion-reason">{s.reason}</p>
              {(s.quote || s.detail) && (
                <details className="suggestion-quote">
                  <summary>Why{s.quote ? ` · ${s.quote.from}` : ''}</summary>
                  {s.detail && <p className="suggestion-detail">{s.detail}</p>}
                  {s.quote && <blockquote>{s.quote.text}</blockquote>}
                </details>
              )}
              <div className="suggestion-actions">
                <span className={`source-tag source-${s.source}`}>{SOURCE[s.source]}</span>
                <button className="link-btn" onClick={() => onDismiss(s)}>Dismiss</button>
                <button className="btn primary small-btn" onClick={() => onApply(s)}>Move</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {dismissedCount > 0 && (
        <button className="link-btn small" onClick={onRestoreDismissed}>Show {dismissedCount} dismissed</button>
      )}
      {info.length > 0 && (
        <details className="position-info">
          <summary>Position effects on your team ({info.length})</summary>
          <ul>
            {info.map((x) => (
              <li key={x.id}>
                <span>{x.title}</span>
                <blockquote>{x.quote.text}</blockquote>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

const SOURCE = { gift: 'Your gift', identity: 'Skill text', tip: 'Player tip' }

function IdentityCard({ identity: i, slot, isDeployed, art, suggestion, onToggle, onSwap }: {
  identity: Identity; slot: number; isDeployed: boolean; art: ArtVariant; suggestion?: string
  onToggle: () => void; onSwap: () => void
}) {
  const selected = slot >= 0
  const role = identityTier(i).role
  const clash = clashLabel(i)
  return (
    <div className={`id-card rarity-${i.rarity ?? 1}${selected ? ' selected' : ''}${selected && !isDeployed ? ' backup' : ''}`}>
      <button className="id-card-main" onClick={onToggle} aria-pressed={selected}
        aria-label={`${selected ? 'Remove' : 'Add'} ${i.sinner}, ${shortName(i)}${selected ? ` (#${slot + 1})` : ''}`}>
        <Portrait identity={i} kind="art" variant={art} />
        {suggestion && <span className="id-card-suggest" title="There's a lineup suggestion for this sinner">{suggestion}</span>}
        <span className="id-card-info">
          <span className="id-card-name">{shortName(i)}</span>
          <span className="id-card-sinner">{i.sinner}{role ? <span className="id-card-role"> · {role}</span> : null}{clash ? <span className={`id-card-clash${clash.strong ? ' strong' : ''}`} title={clash.title}> · {clash.text}</span> : null}</span>
          <span className="id-card-kws">{i.keywords.map((k) => <KeywordChip key={k} keyword={k} />)}</span>
        </span>
        {selected && (
          <span className="id-card-selected">
            <span className="id-card-num">{slot + 1}</span>
            <span className="id-card-label">{isDeployed ? 'Selected' : 'Backup'}</span>
          </span>
        )}
      </button>
      <button className="id-card-swap" onClick={onSwap} title="Change identity" aria-label={`Change ${i.sinner}'s identity`}>
        <span className="id-card-rarity" aria-hidden="true">{'0'.repeat(i.rarity ?? 1)}</span>
        <span className="id-card-swap-label"><span aria-hidden="true">⇄</span> Swap</span>
      </button>
    </div>
  )
}

function IdentityPicker({ sinner, identities, current, art, owned, onPick, onClose }: {
  sinner: Sinner; identities: Identity[]; current: Identity; art: ArtVariant
  /** Null when you haven't marked what you own. */
  owned: ReadonlySet<string> | null
  onPick: (id: string) => void; onClose: () => void
}) {
  const [mineOnly, setMineOnly] = useState(!!owned)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  // Like the game: 000 first, then 00, then 0; alphabetical within each.
  const groups = [3, 2, 1].map((r) => ({
    rarity: r,
    list: identities.filter((i) => (i.rarity ?? 1) === r && (!mineOnly || !owned || owned.has(i.id) || i.id === current.id)).sort((a, b) => shortName(a).localeCompare(shortName(b))),
  })).filter((g) => g.list.length)

  return (
    <div className="picker-backdrop" onClick={onClose}>
      <div className="picker" role="dialog" aria-modal="true" aria-label={`Choose ${sinner}'s identity`} onClick={(e) => e.stopPropagation()}>
        <header className="picker-head">
          <h2>{sinner}</h2>
          {owned && (
            <label className="picker-mine">
              <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Only ones I own
            </label>
          )}
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="picker-scroll">
          {groups.map((g) => (
            <section key={g.rarity} className="picker-group">
              <h3 className={`picker-group-head rarity-${g.rarity}`}>{'0'.repeat(g.rarity)} <span className="muted small">{g.list.length}</span></h3>
              <ul className="picker-list">
                {g.list.map((i) => {
                  const role = identityTier(i).role
                  const clash = clashLabel(i)
                  return (
                    <li key={i.id}>
                      <button className={i.id === current.id ? 'picker-item current' : 'picker-item'} onClick={() => onPick(i.id)}>
                        <Portrait identity={i} kind="profile" variant={art} />
                        <span className="picker-text">
                          <span className="picker-name">{shortName(i)}{owned && !owned.has(i.id) && <span className="tag muted">Not owned</span>}</span>
                          <span className="picker-meta">
                            {role && <span className="muted small">{role}</span>}
                            {clash && <span className={`small id-card-clash${clash.strong ? ' strong' : ''}`} title={clash.title}>{clash.text}</span>}
                            {i.keywords.map((k) => <KeywordChip key={k} keyword={k} />)}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

/** "Build around…" + Build: picks an identity per sinner and a starting order for all 12. */
function BuildControl({ identities, onBuild, canOwned, onOpenMyIdentities }: {
  identities: Identity[]; onBuild: (f: Focus, ownedOnly: boolean) => void; canOwned: boolean; onOpenMyIdentities: () => void
}) {
  const traits = useMemo(() => traitOptions(identities), [identities])
  const [focus, setFocus] = useState('')
  const [mine, setMine] = useState(true)
  const ownedOnly = canOwned && mine
  return (
    <span className="build-control" data-tour="build" title={`Picks an identity per sinner for a keyword or affiliation and a starting order for all 12${ownedOnly ? ', from the identities you own' : ''}.`}>
      <select aria-label="Build a team around" value={focus} onChange={(e) => setFocus(e.target.value)}>
        <option value="">Build a team around…</option>
        <optgroup label="Keyword">
          {CORE_KEYWORDS.map((k) => <option key={k} value={focusKey({ kind: 'keyword', value: k })}>{k}</option>)}
        </optgroup>
        <optgroup label="Affiliation">
          {traits.map((t) => (
            <option key={t.name} value={focusKey({ kind: 'trait', value: t.name })}>{t.name} ({t.sinners} sinners)</option>
          ))}
        </optgroup>
      </select>
      {canOwned ? (
        <label className="build-mine" title="Only use identities you marked in My identities">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only mine
        </label>
      ) : (
        // t12: nothing marked yet, so Build can't stick to what you own; say so instead of hiding it.
        <span className="build-note small muted" title="You haven't marked any identities as owned, so Build picks from all of them">
          From every identity ·{' '}
          <button type="button" className="link-btn accent" onClick={onOpenMyIdentities}>mark yours →</button>
        </span>
      )}
      <button className="btn small-btn" disabled={!parseFocus(focus)} onClick={() => { const f = parseFocus(focus); if (f) onBuild(f, ownedOnly) }}>
        Build
      </button>
    </span>
  )
}

/** The keyword teams you can build from what you own (recommendations for what you have). */
function OwnedTeamsBox({ ownedIdentities, ownedTeams, onBuildOwned, onOpenMyIdentities }: Props) {
  return (
    <section className="side-box owned-teams" data-tour="owned-teams">
      <h3>Best teams from what you own</h3>
      {!ownedIdentities ? (
        <p className="hint small">
          Mark the identities you own to see which keyword teams you can build best.{' '}
          <button className="link-btn accent" onClick={onOpenMyIdentities}>Mark my identities →</button>
        </p>
      ) : (
        <>
          <ul className="owned-team-list">
            {ownedTeams.slice(0, 4).map((t) => (
              <li key={t.keyword}>
                <KeywordChip keyword={t.keyword} />
                <span className="owned-team-bar" aria-hidden="true"><span style={{ width: `${Math.round(t.score * 100)}%` }} /></span>
                <span className="small muted">{t.filled}/7 fit</span>
                <button className="btn small-btn" onClick={() => onBuildOwned({ kind: 'keyword', value: t.keyword })}
                  title={`Build a ${t.keyword} team from the identities you own`}>Build</button>
              </li>
            ))}
          </ul>
          <p className="hint small">How well your best 7 for each status keyword fit it and how strong they are. For identities worth getting, see Rankings.</p>
        </>
      )}
    </section>
  )
}
