import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EvaluateTab } from './components/EvaluateTab'
import { EventsTab } from './components/EventsTab'
import { ShopAdvice } from './components/ShopAdvice'
import { REFRESH_KEY, ShopRefresh, refreshesHere, type RefreshDone } from './components/ShopRefresh'
import { HiddenStageCard } from './components/HiddenStage'
import { CostAsk } from './components/CostAsk'
import { MissingLine, ShopOverview } from './components/ShopOverview'
import { saveAdvice, meterAfter } from './lib/costsave'
import type { FuseOdds } from './lib/fusion'
import { NO_SHOP_SWAPS, limitSwaps, missingId, shopFusions, shopMoves, swapsLeft, type ShopMove, type ShopSwapsDone } from './lib/shopoverview'
import { floorsWeight, planSwaps, SWAPS } from './lib/skillswap'
import { CostNow, type CostChange } from './components/CostNow'
import { Celebration, partyOf, type Party } from './components/Celebration'
import { rareFind, rareStyle } from './lib/rare'
import { pricesFor } from './lib/shopprices'
import { ImportTab } from './components/ImportTab'
import { UpgradesTab } from './components/UpgradesTab'
import { Welcome } from './components/Welcome'
import { FusionTab } from './components/FusionTab'
import { GiftList } from './components/GiftList'
import { OwnedGifts, PickupBox } from './components/OwnedGifts'
import { PlanPanel } from './components/PlanPanel'
import { PreRunTab } from './components/PreRunTab'
import { AdversityTab } from './components/AdversityTab'
import { EMPTY_ADVERSITY, FIRST_OFFER, hasAdversities, inflationFrom, type AdversityState } from './lib/adversity'
import { EMPTY_PRERUN, type PreRunState } from './lib/prerun'
import { starcloudKeep } from './lib/costkeep'
import { floorNotes, freeRefreshes, shopNotes, shopTierCost, startingCost } from './lib/buffeffects'
import { BuffNotes } from './components/BuffNotes'
import { LineupTools, PresetBox } from './components/PresetBox'
import { availability, shoppingOrder } from './lib/plan'
import { CurrentPack, PackList } from './components/PackList'
import { prioritizePacks, routeScores } from './lib/packroute'
import { allPackEvents, packEvents as packEventsFor, usualEvents, usualWorth } from './lib/packevents'
import { eventsForPack } from './lib/events'
import { FormationBar } from './components/FormationBar'
import { CostBox, RunPanel } from './components/RunPanel'
import { RunBar } from './components/RunBar'
import { RewardPicker } from './components/RewardPicker'
import { withFloor } from './lib/run'
import { SkillsTab } from './components/SkillsTab'
import { SyncButton, SyncDialogs, SyncLoadingBar, SyncProblemBar } from './components/SyncPanel'
import { FeedbackButton, FeedbackProvider } from './components/FeedbackDialog'
import { TeamTab } from './components/TeamTab'
import { KeywordChip } from './components/bits'
import { gameData } from './lib/data'
import {
  DEFAULT_RUN, ENHANCE_COST, defaultFloors, makeContext, withPack, packInDifficulty, playedPacks, packOnFloor, packsByGift, rankGifts, rankThemePacks, teamFocus,
  type Difficulty, type GiftScore, type RunSettings,
} from './lib/scoring'
import { giftVerdict } from './lib/evaluate'
import { DEFAULT_DEPLOYED } from './lib/lineup'
import { usePersistentState } from './lib/storage'
import { OWNED_IDENTITIES_KEY, hasMarkedIdentities, ownedIdentitySet } from './lib/myidentities'
import { MyCollection } from './components/MyCollection'
import { OWNED_EGOS_KEY, hasMarkedEgos, ownedEgoSet } from './lib/myegos'
import { ownedKeywordTeams } from './lib/rankings'
import { RankingsPage } from './components/RankingsPage'
import { GiftPage, type GiftForTeam } from './components/GiftPage'
import { navigate, readRoute, useRoute } from './lib/route'
import { Tour, type TourStep } from './components/Tour'
import { SETUP_KEY, SetupWizard, type SetupState } from './components/SetupWizard'
import { StartRun } from './components/StartRun'
import { SettingsPage } from './components/SettingsPage'
import { sync } from './lib/sync'
import type { SummaryLookups } from './lib/transfer'
import { hasOrder, makePreset, presetMatches, restoreSelection, restoreTeam, validPresets, type Equipped, type TeamPreset } from './lib/presets'
import type { TierOverrides } from './lib/strength'
import type { ArtVariant } from './lib/images'
import { lineupSuggestions, moveTo } from './lib/ordering'
import type { SwapState } from './lib/skillswap'
import { withSwaps } from './lib/battle'
import type { EgoLoadout } from './lib/ego'
import { buildTeam, suggestOrder } from './lib/teambuilder'
import { addGift, isVestige, removeOne } from './lib/vestiges'
import { SINNERS, type Gift, type Identity, type Sinner } from './lib/types'

/** The Super Shop chance read off a floor's shop, and Cost marked spent there since. */
type SuperMeter = { floor: number | null; pct: number | null; spent?: number }
type Tab = 'team' | 'identities' | 'settings' | 'start' | 'prerun' | 'shophome' | 'gifts' | 'packs' | 'fusion' | 'upgrades' | 'events' | 'evaluate' | 'skills' | 'import' | 'rewards' | 'boss' | 'best' | 'rank-gifts' | 'rank-ids' | 'rank-egos' | 'adversity'
const TABS: Tab[] = ['team', 'identities', 'settings', 'start', 'prerun', 'shophome', 'gifts', 'packs', 'fusion', 'upgrades', 'events', 'evaluate', 'skills', 'import', 'rewards', 'boss', 'best', 'rank-gifts', 'rank-ids', 'rank-egos', 'adversity']

/**
 * Two places (Finley, 2026-11-15): Home, with your team and lineups, owned identities and settings;
 * and the Run. Entering a run asks for the lineup and difficulty, then Before the run (Starlight
 * buffs, starting gifts), then follows each floor: pick a pack, fight your way through its battles
 * and "?" events, shop, then the boss, and on to the next floor (Next phase). "Run setup" in the
 * run bar goes back to the start questions. Best gifts, Evaluate and Import gifts are in Tools.
 * Rankings (Finley, 2026-11-15): the best of everything for Mirror Dungeon whatever you own; what to
 * do with what you own stays on Home's Team & lineups.
 */
type Stage = 'home' | 'rankings' | 'start' | 'packs' | 'fights' | 'shop' | 'boss' | 'adversity' | 'yourgifts'
type RunStage = 'packs' | 'fights' | 'shop' | 'boss' | 'adversity'
const STAGE_OF: Record<Tab, Stage> = {
  team: 'home', identities: 'home', settings: 'home', start: 'start', prerun: 'start',
  packs: 'packs', rewards: 'fights', events: 'fights',
  shophome: 'shop', gifts: 'shop', fusion: 'shop', upgrades: 'shop', skills: 'shop', boss: 'boss', adversity: 'adversity',
  evaluate: 'yourgifts', import: 'yourgifts', best: 'yourgifts', 'rank-gifts': 'rankings', 'rank-ids': 'rankings', 'rank-egos': 'rankings',
}
/** Left to right, for which way a screen slides in. */
const STAGE_INDEX: Record<Stage, number> = { home: 0, rankings: 1, start: 2, packs: 3, fights: 4, shop: 5, boss: 6, adversity: 7, yourgifts: 8 }
const STAGES: { id: RunStage; tab: Tab; label: string; hint: string }[] = [
  { id: 'packs', tab: 'packs', label: 'Pick a pack', hint: "The floor's theme pack" },
  { id: 'fights', tab: 'events', label: 'Fights & events', hint: 'Gifts, "?" events' },
  { id: 'shop', tab: 'shophome', label: 'Shop', hint: 'Buy, enhance, swap' },
  { id: 'boss', tab: 'boss', label: 'Boss', hint: 'Boss, floor reward' },
  // Parallel Superposition EXTREME only (15-floor EXTREME runs): after clearing floors 10–14.
  { id: 'adversity', tab: 'adversity', label: 'Adversities', hint: 'After floors 10–14' },
]
/** Screens with parts of their own, and the parts. */
const SUB_TABS: Partial<Record<Stage, { id: Tab; label: string }[]>> = {
  home: [{ id: 'team', label: 'Team & lineups' }, { id: 'identities', label: 'My identities & E.G.O' }, { id: 'settings', label: 'Settings' }],
  rankings: [{ id: 'rank-gifts', label: 'E.G.O gifts' }, { id: 'rank-ids', label: 'Identities' }, { id: 'rank-egos', label: 'E.G.O' }],
  shop: [{ id: 'shophome', label: 'Overview' }, { id: 'gifts', label: 'Buy' }, { id: 'fusion', label: 'Fuse' }, { id: 'upgrades', label: 'Enhance' }, { id: 'skills', label: 'Skill swaps' }],
}
/** The questions before floor 1. */
const START_STEPS: { id: Tab; label: string }[] = [
  { id: 'start', label: 'Lineup & difficulty' },
  { id: 'prerun', label: 'Before the run' },
]

/** The guided tour (Welcome › Take the tour, Settings): the real screens, one part at a time. */
const TOUR: TourStep<Tab>[] = [
  { title: 'Welcome to GesellschaftMD', text: <>A quick look around: about a minute. It points at the real screens, so everything you see here is where it'll be later. Use <b>Next</b> or the arrow keys.</> },
  { target: 'home-nav', tab: 'team', title: 'Home: your team', text: 'Home holds what stays between runs: your team and saved lineups, the identities and E.G.O you own, and settings.' },
  { target: 'tab-identities', title: 'Tell it what you own', text: 'Mark the identities and E.G.O you have, by hand or by dropping in screenshots of your in-game lists. Recommendations then stick to what you can actually field.' },
  { target: 'team-grid', tab: 'team', title: 'Your lineup', text: 'Click sinners in the order you want them deployed, like in game. Swap changes an identity; the side panel suggests better orders as your run changes.' },
  { target: 'build', title: 'Build a team for you', text: 'Pick a status keyword (Burn, Bleed, Poise…) or an affiliation and Build fills in an identity per sinner and an order. Tick "Only mine" to use only what you own.' },
  { target: 'owned-teams', title: 'Best teams from what you own', text: 'Which keyword teams your collection is strongest at, with one click to build one.' },
  { target: 'ego-loadout', title: 'E.G.O loadout', text: "Each deployed sinner's E.G.O. Suggestions (★) come from the E.G.O you own; the loadout changes how much E.G.O gifts and skill swaps are worth." },
  { target: 'rankings-nav', tab: 'rank-gifts', title: 'Rankings: the best of the best', text: 'The best E.G.O gifts and identities for Mirror Dungeon, whatever you own: for planning what to chase, not just this run.' },
  { target: 'gift-filters', tab: 'rank-gifts', title: 'Best gifts by keyword', text: 'See the best gifts overall, for any team, or for one keyword\'s team.' },
  { target: 'get-next', tab: 'rank-ids', title: 'Worth getting next', text: 'Identities you don\'t have yet that would most improve the teams you can build. Handy before spending Lunacy or Thread.' },
  { target: 'run-nav', tab: 'start', title: 'Start a run', text: 'When you go in: pick the lineup and difficulty, then your Starlight buffs and starting gifts. After that it follows each floor: pick a pack, fights and events, the shop, then the boss.' },
  { target: 'start-run', tab: 'start', title: 'During the run', text: 'Every gift, pack and event choice is judged for the team you picked. "Run setup" in the run bar comes back here if you change your mind.' },
  { target: 'your-gifts', tab: 'best', title: 'Gifts for your team', text: 'Next to the floor-by-floor steps, but not one of them: every gift ranked for your team and run right now. The bar at the top checks any gift or theme pack, and the corner button reads the gifts you have from screenshots. Check it any time.' },
  { target: 'sync', title: 'Keep it everywhere', text: 'Sign in with Google to save your team, collection and run to your account, so it\'s there on any computer or phone. Or save a backup file.' },
  { target: 'title', title: "That's it!", text: <>The GesellschaftMD title takes you back to the home page. You can take this tour again from <b>Home › Settings</b>. Good luck down there, Manager.</> },
]

/** The "Try a demo team" run: a Heishou lineup on Hard, floor 3, with a few gifts already picked up. */
const DEMO = {
  team: {
    'Hong Lu': 'the-lord-of-hongyuan-hong-lu', Faust: 'heishou-pack-mao-branch-adept-faust',
    'Ryōshū': 'heishou-pack-mao-branch-ryoshu', Outis: 'heishou-pack-mao-branch-outis',
    Ishmael: 'family-hierarch-candidate-ishmael', Rodion: 'heishou-pack-si-branch-rodion',
    Gregor: 'heishou-pack-si-branch-gregor', Sinclair: 'heishou-pack-you-branch-sinclair',
    Heathcliff: 'heishou-pack-you-branch-adept-heathcliff', 'Don Quixote': 'heishou-pack-wei-branch-don-quixote',
    'Yi Sang': 'heishou-pack-wu-branch-adept-yi-sang', Meursault: 'cinq-assoc-west-section-3-meursault',
  } as Equipped,
  order: ['Hong Lu', 'Faust', 'Ryōshū', 'Outis', 'Ishmael', 'Rodion', 'Gregor', 'Sinclair', 'Heathcliff', 'Don Quixote', 'Yi Sang', 'Meursault'] as Sinner[],
  owned: ['thrill', 'glyph-of-glass-shards', 'sundered-memory'],
}

/** Show the welcome screen on a first visit (or with #welcome in the address). */
/** Confetti for a cleared run: what was cleared, and with how many gifts (null: a preview). */
function runParty(run: RunSettings, gifts: number | null = null): Party {
  const level = { normal: 'Normal', hard: 'Hard', extreme: 'Extreme' }[run.difficulty] ?? run.difficulty
  return {
    style: 'confetti', kicker: gifts === null ? 'Preview' : 'Run complete!', seed: `run-${Date.now()}`,
    title: `${level} Mirror Dungeon cleared`,
    sub: gifts === null ? 'This shows when you finish a run.' : `All ${run.floors} floors, with ${gifts} E.G.O gift${gifts === 1 ? '' : 's'}. Nicely done.`,
  }
}

function firstVisit(): boolean {
  try {
    return location.hash === '#welcome' || localStorage.getItem('limbussite.welcomed.v1') === null
  } catch {
    return true
  }
}

/** Lineups saved before the Team tab (team + order) become the selection. */
function legacySelection(): Sinner[] {
  try {
    const team = JSON.parse(localStorage.getItem('limbussite.team.v1') ?? '{}') as Equipped
    const order = JSON.parse(localStorage.getItem('limbussite.order.v1') ?? '[]') as Sinner[]
    const picked = SINNERS.filter((s) => team[s])
    return [...order.filter((s) => picked.includes(s)), ...picked.filter((s) => !order.includes(s))]
  } catch {
    return []
  }
}

/** The run starts from the old Theme packs floor filter, if there was one. */
function legacyRun(): RunSettings {
  try {
    const old = JSON.parse(localStorage.getItem('limbussite.floor.v1') ?? 'null') as { difficulty?: Difficulty } | null
    const difficulty = old?.difficulty ?? 'normal'
    return { ...DEFAULT_RUN, difficulty, floors: defaultFloors(difficulty) }
  } catch {
    return DEFAULT_RUN
  }
}

export default function App() {
  // A page with its own address (a gift's page, /gifts/<id>/), or null for the main site.
  const route = useRoute()
  const [team, setTeam] = usePersistentState<Equipped>('limbussite.team.v1', {})
  const [firstSelection] = useState(legacySelection)
  const [selection, setSelection] = usePersistentState<Sinner[]>('limbussite.selection.v1', firstSelection)
  const [owned, setOwned] = usePersistentState<string[]>('limbussite.owned.v1', [])
  /** Identities you own (Tools > My identities), base ones not stored. */
  const [myIdentities, setMyIdentities] = usePersistentState<string[]>(OWNED_IDENTITIES_KEY, [])
  /** E.G.O you own (Home › My identities & E.G.O › E.G.O), starting ones not stored. */
  const [myEgos, setMyEgos] = usePersistentState<string[]>(OWNED_EGOS_KEY, [])
  /** Upgrade level of gifts you've enhanced this run (Upgrades tab). */
  const [enhanced, setEnhanced] = usePersistentState<Record<string, number>>('limbussite.enhanced.v1', {})
  /** Before the run: Starlight buffs you took, your starting keyword, Starlight to spend. */
  const [prerun, setPrerun] = usePersistentState<PreRunState>('limbussite.prerun.v1', EMPTY_PRERUN)
  /** Parallel Superposition: adversities taken this run, risk setting, Projection Rate this week. */
  const [adversity, setAdversity] = usePersistentState<AdversityState>('limbussite.adversity.v1', EMPTY_ADVERSITY)
  const [offered, setOffered] = usePersistentState<string[]>('limbussite.offered.v1', [])
  const [firstRun] = useState(legacyRun)
  const [run, setRun] = usePersistentState<RunSettings>('limbussite.run.v1', firstRun)
  const [storedTab, setStoredTab] = usePersistentState<string>('limbussite.tab.v1', 'team')
  const tab: Tab = storedTab === 'fusions' ? 'fusion' : (TABS as string[]).includes(storedTab) ? storedTab as Tab : 'team'
  const stage = STAGE_OF[tab]
  // A screen with parts opens on the part you used last; Tools' Back returns to the last run screen.
  const [subTabs, setSubTabs] = usePersistentState<Partial<Record<Stage, Tab>>>('limbussite.subtab.v1', {})
  // The run screen you were last on, for the Run button.
  const [lastRunTab, setLastRunTab] = useState<Tab | null>(null)
  // Which way the screen slides in: forward through the floor, or back.
  const [direction, setDirection] = useState<'fwd' | 'back'>('fwd')
  const setTab = (t: Tab) => {
    // "Marked done … Undo" on the shop overview only lasts until you go elsewhere.
    if (t !== 'shophome') setLastMove(null)
    const to = STAGE_OF[t]
    if (SUB_TABS[to]) setSubTabs((m) => ({ ...m, [to]: t }))
    if (to === 'packs' || to === 'fights' || to === 'shop' || to === 'boss' || to === 'adversity') setLastRunTab(t)
    if (to !== stage) setDirection(STAGE_INDEX[to] >= STAGE_INDEX[stage] ? 'fwd' : 'back')
    setStoredTab(t)
  }
  const openStage = (s: RunStage | 'home' | 'rankings' | 'yourgifts') => {
    // The shop opens on its overview (what to spend on) every time.
    const sub = s === 'shop' ? undefined : subTabs[s]
    setTab(sub && STAGE_OF[sub] === s ? sub : s === 'home' ? 'team' : s === 'rankings' ? 'rank-gifts' : s === 'yourgifts' ? 'best'
      : STAGES.find((x) => x.id === s)!.tab)
  }
  // Making or editing a lineup from the start-of-run questions: Home's Team page offers a way back.
  const [buildingForRun, setBuildingForRun] = useState(false)
  // "Floor 3 cleared" / "Run cleared", shown for a moment after the boss.
  const [cleared, setCleared] = useState<{ key: number; title: string; sub: string } | null>(null)
  // "Run cleared · Undo" for a while after finishing a run.
  const [finishUndo, setFinishUndo] = useState<{ key: number; undo: () => void } | null>(null)
  const [bossSearch, setBossSearch] = useState(false)
  const [runOpen, setRunOpen] = useState(false)
  const [giftsOpen, setGiftsOpen] = useState(false)
  // Screenshot import: a corner button on Gifts for your team (and in Gifts you have) opens it.
  const [importOpen, setImportOpen] = useState(false)
  const [swaps, setSwaps] = usePersistentState<SwapState>('limbussite.swaps.v1', {})
  const [deployed, setDeployed] = usePersistentState<number>('limbussite.deployed.v3', DEFAULT_DEPLOYED)
  // Ratings set in an earlier version still count; there's no UI for them now that tiers aren't shown.
  const [tiers] = usePersistentState<TierOverrides>('limbussite.tiers.v1', {})
  // v2: threadspun became the default (v1 defaulted to base).
  const [art, setArt] = usePersistentState<ArtVariant>('limbussite.art.v2', 'uptie')
  const [dismissed, setDismissed] = usePersistentState<string[]>('limbussite.dismissed.v1', [])
  // Fusion tab: are you at a Super Shop? Stays on across tabs and reloads until you turn it off.
  const [superShop, setSuperShop] = usePersistentState<boolean>('limbussite.supershop.v1', false)
  // Random fusions at a Super Shop: 4+ gifts for 99%, or at most 3 for 90% to keep more gifts (Finley, 2026-11-23).
  const [fuseOdds, setFuseOdds] = usePersistentState<FuseOdds>('limbussite.fuseodds.v1', 'safe')
  // Equipped E.G.O per sinner and grade (Team tab).
  const [loadout, setLoadout] = usePersistentState<EgoLoadout>('limbussite.egos.v1', {})
  // Saved lineups (strip above the lineup; Manage opens the full list) and the one last loaded or saved.
  const [storedPresets, setPresets] = usePersistentState<TeamPreset[]>('limbussite.presets.v1', [])
  const presets = useMemo(() => validPresets(storedPresets), [storedPresets])
  const [activePreset, setActivePreset] = usePersistentState<string | null>('limbussite.presets.active.v1', null)

  const identitiesById = useMemo(() => new Map(gameData.identities.map((i) => [i.id, i])), [])
  // What you own (Home › My identities & E.G.O); null until you've marked any.
  const markedIds = hasMarkedIdentities(myIdentities, gameData.identities)
  const ownedIds = useMemo(() => ownedIdentitySet(myIdentities, gameData.identities), [myIdentities])
  const ownedEgoIds = useMemo(() => (hasMarkedEgos(myEgos, gameData.egos ?? []) ? ownedEgoSet(myEgos, gameData.egos ?? []) : null), [myEgos])
  const ownedTeams = useMemo(() => (markedIds && tab === 'team' ? ownedKeywordTeams(gameData, ownedIds, tiers) : []), [markedIds, ownedIds, tab, tiers])
  const packsById = useMemo(() => new Map(gameData.themePacks.map((p) => [p.id, p])), [])
  const packsForGift = useMemo(() => packsByGift(gameData.themePacks), [])
  // Every sinner shows an identity: the one you picked, or their base LCB Sinner.
  const equipped = useMemo(() => {
    const out = {} as Record<Sinner, Identity>
    for (const s of SINNERS) {
      const own = team[s] ? identitiesById.get(team[s]!) : undefined
      const mine = gameData.identities.filter((i) => i.sinner === s)
      out[s] = own ?? mine.find((i) => i.name.startsWith('LCB Sinner')) ?? mine[0]
    }
    return out
  }, [team, identitiesById])
  const order = useMemo(() => selection.filter((s, k) => SINNERS.includes(s) && selection.indexOf(s) === k), [selection])
  // Every sinner's identity as a preset saves it (presets also keep the order, if one is picked).
  const currentTeam = useMemo<Equipped>(
    () => Object.fromEntries(SINNERS.map((s) => [s, equipped[s]?.id ?? null])) as Equipped,
    [equipped],
  )
  const knownIdentities = useMemo(() => new Set(gameData.identities.map((i) => i.id)), [])
  // Load a saved lineup: its identities, and its order if it saved one.
  const applyLineup = (t: Equipped, sel?: Sinner[]) => {
    setTeam(restoreTeam(t, knownIdentities))
    if (sel) setSelection(restoreSelection(sel))
  }
  const [managing, setManaging] = useState(false)
  // Before the team is replaced (a saved lineup or a new one for the run): keep an unsaved team as a lineup.
  const keepCurrent = () => {
    if (order.length && !presets.some((p) => presetMatches(p, currentTeam, order))) {
      const kept = makePreset('Previous team', currentTeam, order, presets)
      setPresets([...presets, kept])
    }
  }
  const useLineupForRun = (p: TeamPreset) => {
    if (presetMatches(p, currentTeam, order)) { setActivePreset(p.id); return }
    keepCurrent()
    applyLineup(p.team, hasOrder(p) ? restoreSelection(p.selection) : undefined)
    setActivePreset(p.id)
  }
  // Your data: cloud sync and backup files (SyncPanel.tsx).
  const [dataOpen, setDataOpen] = useState(false)
  const lookups = useMemo<SummaryLookups>(() => ({
    identities: identitiesById,
    gifts: new Map(gameData.gifts.map((g) => [g.id, g])),
    packs: packsById,
  }), [identitiesById, packsById])
  useEffect(() => sync.init(lookups), [lookups])
  const syncDialogs = <SyncDialogs open={dataOpen} onClose={() => setDataOpen(false)} look={lookups} />
  // Welcome screen: first visit, or the GesellschaftMD title.
  // Opening a gift's page from a link skips the welcome screen and first-time setup.
  const [home, setHome] = useState(() => firstVisit() && !readRoute())
  const [, setWelcomed] = usePersistentState<boolean>('limbussite.welcomed.v1', false)
  const leaveHome = (to: Tab) => { setHome(false); setSetupOpen(false); setWelcomed(true); setTab(to); window.scrollTo(0, 0) }
  const [touring, setTouring] = useState(false)
  const startTour = () => { leaveHome('team'); setTouring(true) }
  // First-time setup (sign in, identities you own): until you finish or skip it, it opens
  // for anyone who hasn't set anything up yet (no lineup, no identities marked).
  const [setupState, setSetupState] = usePersistentState<SetupState>(SETUP_KEY, null)
  const unconfigured = order.length === 0 && !hasMarkedIdentities(myIdentities, gameData.identities)
    && !hasMarkedEgos(myEgos, gameData.egos ?? [])
  const [setupOpen, setSetupOpen] = useState(() => !home && !readRoute() && setupState === null && unconfigured)
  const openSetup = () => { setHome(false); setWelcomed(true); setSetupOpen(true); window.scrollTo(0, 0) }
  const loadDemo = () => {
    // Keep the lineup you had: save it first unless it's already saved.
    if (order.length && !presets.some((p) => presetMatches(p, currentTeam, order))) {
      const kept = makePreset('Before demo', currentTeam, order, presets)
      setPresets([...presets, kept])
    }
    const known = new Set(gameData.gifts.map((g) => g.id))
    setTeam(restoreTeam(DEMO.team, knownIdentities))
    setSelection(DEMO.order)
    setDeployed(7)
    setOwned(DEMO.owned.filter((id) => known.has(id)))
    setOffered([])
    setDismissed([])
    setRun({ difficulty: 'hard', floors: defaultFloors('hard'), floor: 3, pack: null })
    setActivePreset(null)
    leaveHome('gifts')
  }
  const teamIdentities = useMemo(() => order.map((s) => equipped[s]).filter(Boolean), [order, equipped])
  // The same context with other gifts owned (starting-gift picks try gifts one at a time).
  const rebuildCtx = useCallback(
    (ids: string[]) => makeContext(gameData, teamIdentities, ids, { deployed, tiers, run, loadout, swaps }),
    [teamIdentities, deployed, tiers, run, loadout, swaps],
  )
  // At the last floor's shop, a regular one, or later on that floor: no Super Shop is left this
  // run, so Super Shop recipes (Lunar Memory) can't be made and their pieces aren't worth keeping.
  const noSuperShopLeft = run.floor !== null && run.floor >= run.floors
    && ((stage === 'shop' && !(superShop && run.difficulty !== 'normal')) || stage === 'boss')
  // Inflation taken (Finley, 2026-11-24): every shop price goes up from the floor after it's chosen.
  const inflationKey = adversity.taken.join('|')
  const ctxRun = useMemo(() => {
    const inflation = hasAdversities(run) ? inflationFrom(inflationKey ? inflationKey.split('|') : []) : []
    return noSuperShopLeft || inflation.length ? { ...run, ...(noSuperShopLeft ? { noSuperShopLeft } : {}), ...(inflation.length ? { inflation } : {}) } : run
  }, [run, noSuperShopLeft, inflationKey])
  const ctx = useMemo(
    () => makeContext(gameData, teamIdentities, owned, { deployed, tiers, run: ctxRun, loadout, swaps }),
    [teamIdentities, owned, deployed, tiers, ctxRun, loadout, swaps],
  )
  // Event checks use the skills each sinner has now: after skill swaps, a skill swapped away
  // completely can't be rolled (Finley: Thumb Meursault had only Wrath skills left).
  const eventTeam = useMemo(
    () => (teamIdentities.length ? teamIdentities : ctx.members).map((i) => withSwaps(i, swaps[i.id])),
    [teamIdentities, ctx.members, swaps],
  )
  // Suggestions update live as gifts and identities change; nothing moves until you press Move.
  const lineup = useMemo(
    () => lineupSuggestions(gameData, teamIdentities, deployed, owned, tiers),
    [teamIdentities, deployed, owned, tiers],
  )
  const suggestions = lineup.suggestions.filter((s) => !dismissed.includes(s.id))
  const suggestedTo = Object.fromEntries(suggestions.map((s) => [s.sinner, s.to])) as Partial<Record<Sinner, number>>
  const focus = teamFocus(ctx.profile)
  const traitsOnTeam = [...ctx.profile.traitCounts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])
  const rankedGifts = useMemo(() => rankGifts(ctx), [ctx])
  // At the shop: gifts only this floor's pack has (now or never) ahead of ones any shop sells.
  const shopRanked = useMemo(() => shoppingOrder(rankedGifts, ctx, packsForGift), [rankedGifts, ctx, packsForGift])
  // Save or spend on this floor (Finley, 2026-11-23), and the Super Shop chance the shop shows (per floor).
  // `spent`: Cost marked spent at this shop since you entered it (buys, enhancing, swaps, refreshes):
  // every 20 adds 1%, so the chance goes up with each purchase (Finley, 2026-12-18). Entering the
  // chance again (read off the game) starts the count over.
  const [superMeter, setSuperMeter] = usePersistentState<SuperMeter>('limbussite.supermeter.v1', { floor: null, pct: null })
  const meterEntered = superMeter.floor === run.floor ? superMeter : null
  const meterHere = meterEntered && meterEntered.pct !== null ? meterAfter(meterEntered.pct, meterEntered.spent ?? 0) : null
  const saveAdv = useMemo(() => (stage === 'shop' ? saveAdvice(ctx, rankedGifts, packsForGift, { meter: meterHere }) : undefined),
    [stage, ctx, rankedGifts, packsForGift, meterHere])
  // The route over the whole run (packroute.ts) is internal: it orders the packs in view so one
  // that's about to stop showing up comes before one that will still be around later.
  const routeScoresAll = useMemo(() => (tab === 'packs' && ctx.profile.size && run.floor !== null ? routeScores(ctx) : []), [ctx, tab, run.floor])
  const { order: rankedPacks, advice: packAdvice } = useMemo(() => {
    const offeredPacks = offered.map((id) => packsById.get(id)).filter((p) => !!p)
    // Packs you've played on earlier floors can't be picked again this run.
    const played = playedPacks(run)
    const inView = offeredPacks.length ? offeredPacks
      : run.floor !== null
        ? gameData.themePacks.filter((p) => packOnFloor(p, run.difficulty, run.floor!) && !played.has(p.id))
        : gameData.themePacks.filter((p) => packInDifficulty(p, run.difficulty))
    return prioritizePacks(routeScoresAll, rankThemePacks(ctx, inView), run, offeredPacks.length > 0)
  }, [ctx, offered, packsById, run, routeScoresAll])
  const currentPack = run.pack ? packsById.get(run.pack) ?? null : null
  // Per pack: whether its "?" event nodes are worth walking into for this team (packevents.ts).
  const packEvents = useMemo(
    () => (tab === 'packs' && ctx.profile.size
      ? allPackEvents(gameData.themePacks, gameData.events ?? [], ctx, teamIdentities.length ? teamIdentities : ctx.members)
      : undefined),
    [ctx, tab, teamIdentities],
  )
  // Fights & events: the floor's pack at the top, with its events and gifts (as on Pick a pack).
  const currentPackScore = useMemo(
    () => (stage === 'fights' && currentPack ? rankThemePacks(ctx, [currentPack])[0] ?? null : null),
    [stage, currentPack, ctx],
  )
  const currentPackEvents = useMemo(() => {
    if (stage !== 'fights' || !currentPack || !ctx.profile.size) return undefined
    const team = teamIdentities.length ? teamIdentities : ctx.members
    const events = gameData.events ?? []
    return packEventsFor(currentPack, events, ctx, team, usualWorth(usualEvents(events, gameData.themePacks), ctx, team))
  }, [stage, currentPack, ctx, teamIdentities])
  // Gifts you can get on the floor you're on (shops, rewards, this floor's packs).
  const availableNow = useMemo(
    () => new Set(gameData.gifts.filter((g) => availability(g, ctx, packsForGift).where === 'now').map((g) => g.id)),
    [ctx, packsForGift],
  )
  // Gifts and Skill Replacements this floor's shop didn't have, even after refreshing (Finley,
  // 2026-12-18): "gift:<id>" / "sinner:<identity id>" (lib/shopoverview.ts missingId). Left out of
  // this shop's advice so it shows what's left; a new floor (or Clear run) starts with none.
  const [shopMissing, setShopMissing] = usePersistentState<{ floor: number | null; ids: string[] }>('limbussite.shopmissing.v1', { floor: null, ids: [] })
  const missingHere = useMemo(() => new Set(shopMissing.floor === run.floor ? shopMissing.ids : []), [shopMissing, run.floor])
  const setMissing = (id: string, on: boolean) => setShopMissing((s) => {
    const ids = s.floor === run.floor ? s.ids : []
    return { floor: run.floor, ids: on ? [...new Set([...ids, id])] : ids.filter((x) => x !== id) }
  })
  // What this shop can still sell: this floor's gifts, less the ones it didn't have.
  const shopAvailable = useMemo(() => {
    const gone = [...missingHere].filter((k) => k.startsWith('gift:')).map((k) => k.slice(5))
    if (!gone.length) return availableNow
    const s = new Set(availableNow)
    for (const id of gone) s.delete(id)
    return s
  }, [availableNow, missingHere])
  // Gifts for your team lists only what this run can still give (Finley, 2026-11-15: an EXTREME-only
  // gift has no place in a 5-floor run); the rest can be shown on request.
  const [showUnreachable, setShowUnreachable] = useState(false)
  // Take it / Maybe / Skip on each gift here (Finley, 2026-11-24), judged as in the quick check.
  const judgeGift = useMemo(() => {
    const pos = new Map(rankedGifts.map((g, i) => [g.gift.id, i]))
    return (s: GiftScore) => giftVerdict(s, ctx, rankedGifts, pos.get(s.gift.id) ?? -1)
  }, [ctx, rankedGifts])
  // A gift's page: how it does for your team (only with a team picked).
  const routeGiftForTeam = useMemo<GiftForTeam | null>(() => {
    if (route?.kind !== 'gift' || !teamIdentities.length) return null
    const i = rankedGifts.findIndex((g) => g.gift.id === route.id)
    if (i < 0) return null
    return { score: rankedGifts[i], rank: i + 1, of: rankedGifts.length, verdict: judgeGift(rankedGifts[i]) }
  }, [route, teamIdentities, rankedGifts, judgeGift])
  // The header's buttons leave a gift's page for the main site.
  const leaveRoute = () => { if (route) navigate(null) }
  const reachable = useMemo(() => (stage !== 'yourgifts' ? null
    : rankedGifts.filter((r) => availability(r.gift, ctx, packsForGift).where !== 'no')), [stage, rankedGifts, ctx, packsForGift])
  // The Cost you have at the shop: buying, enhancing, swaps and refreshes marked here take their price
  // off (Finley, 2026-11-15). Nothing comes off until you've entered it.
  const [shopCost, setShopCost] = usePersistentState<number | null>('limbussite.cost.v1', null)
  // Ask for the Cost on reaching a floor's shop (Finley, 2026-11-24), once per floor: answered or skipped.
  const [costAsked, setCostAsked] = usePersistentState<number | null>('limbussite.costasked.v1', null)
  const [costLog, setCostLog] = useState<CostChange[]>([])
  // What the shop charges you: Wealth makes gifts and enhancing 1 Cost, Prestige Card & co. 30% off.
  const shopPrices = pricesFor(ctx)
  const spend = (amount: number, label: string) => {
    if (!amount) return
    // Before the Cost is entered, the change is still listed (so it's clear nothing came off).
    if (shopCost !== null) setShopCost((c) => (c === null ? c : Math.max(0, c - amount)))
    // Every Cost spent in a shop raises the next shop's Super Shop chance, Cost entered or not.
    setSuperMeter((s) => (s.floor === run.floor && s.pct !== null ? { ...s, spent: Math.max(0, (s.spent ?? 0) + amount) } : s))
    setCostLog((l) => [{ key: Date.now() + Math.random(), amount, label, untracked: shopCost === null }, ...l].slice(0, 5))
  }
  // Gifts bought since the shop last rolled (Finley, 2026-12-19: a shop only shows so many gifts, and
  // a bought one leaves an empty slot until you refresh). A refresh marked anywhere starts a new roll.
  const [refreshDone] = usePersistentState<RefreshDone>(REFRESH_KEY, { floor: null, n: 0 })
  const shopRoll = refreshesHere(refreshDone, run.floor)
  const [rollBought, setRollBought] = usePersistentState<{ floor: number | null; roll: number; n: number }>('limbussite.rollbought.v1', { floor: null, roll: 0, n: 0 })
  const boughtThisRoll = rollBought.floor === run.floor && rollBought.roll === shopRoll ? rollBought.n : 0
  const countBuy = (delta: number) => setRollBought((b) => {
    const n = b.floor === run.floor && b.roll === shopRoll ? b.n : 0
    return { floor: run.floor, roll: shopRoll, n: Math.max(0, n + delta) }
  })
  /** Buying at the shop: the gift is yours and its price comes off. */
  const buy = (id: string) => {
    const g = ctx.giftsById.get(id)
    if (!g || ctx.owned.has(id)) return own(id)
    own(id)
    spend(shopPrices.gift(g) ?? 0, `Bought ${g.name}`)
    countBuy(1)
  }
  /** Enhancing at the shop: each level up costs its Enhance price (a level taken back gives it back). */
  const shopSetEnhanced = (next: Record<string, number>) => {
    for (const id of new Set([...Object.keys(enhanced), ...Object.keys(next)])) {
      const g = ctx.giftsById.get(id)
      const from = enhanced[id] ?? 0
      const to = next[id] ?? 0
      if (!g || !ENHANCE_COST[g.tier ?? 0] || from === to) continue
      const price = shopPrices.enhance(g, from, to)
      spend(to > from ? price : -price, to > from ? `${g.name} to ${'+'.repeat(to)}` : `${g.name} back to ${'+'.repeat(to) || 'base'}`)
    }
    setEnhanced(next)
  }
  /** Skill swaps at the shop: each swap recorded costs its price (one taken back gives it back). */
  // Skill swaps done at this floor's shop: a regular shop allows 1, a Super Shop 2 + 1 Skill Search
  // (Finley, 2026-11-19; lib/shopoverview.ts SHOP_SWAPS). A new floor starts at 0.
  const [storedShopSwaps, setShopSwaps] = usePersistentState<ShopSwapsDone>('limbussite.shopswaps.v1', NO_SHOP_SWAPS)
  const shopSwaps: ShopSwapsDone = useMemo(() => (storedShopSwaps.floor === run.floor ? storedShopSwaps : { ...NO_SHOP_SWAPS, floor: run.floor }),
    [storedShopSwaps, run.floor])
  const isSuperShop = superShop && run.difficulty !== 'normal'
  const shopSwapsLeft = useMemo(() => swapsLeft(shopSwaps, isSuperShop), [shopSwaps, isSuperShop])
  const shopSetSwaps = (next: SwapState, via: 'random' | 'search' = 'random') => {
    let count = 0
    for (const id of new Set([...Object.keys(swaps), ...Object.keys(next)])) {
      const name = gameData.identities.find((i) => i.id === id)?.sinner ?? 'Swap'
      for (const sw of SWAPS) {
        const d = (next[id]?.[sw.kind] ?? 0) - (swaps[id]?.[sw.kind] ?? 0)
        count += d
        // ID Skill Search (Super Shop): you pick the Sinner, at its own price (Trial Plan Guide doesn't lower it).
        if (d) spend(d * (via === 'search' ? shopPrices.other(sw.search) : shopPrices.swap(sw.cost)), `${name}: skill ${sw.from} → ${sw.to}${via === 'search' ? ' (Skill Search)' : ''}${d < 0 ? ' taken back' : ''}`)
      }
    }
    if (count) setShopSwaps({ ...shopSwaps, [via]: Math.max(0, shopSwaps[via] + count) })
    setSwaps(next)
  }
  // The shop overview: buying, enhancing and skill swaps on one list (lib/shopoverview.ts).
  const shopOverview = useMemo(() => {
    // The Buy tab needs it too, for refreshing the shop (Finley, 2026-11-24).
    if ((tab !== 'shophome' && tab !== 'gifts') || !teamIdentities.length) return []
    const owned = [...ctx.owned].map((id) => ctx.giftsById.get(id)).filter((g): g is Gift => !!g)
    const plans = planSwaps(teamIdentities.slice(0, deployed), swaps, owned, { egos: gameData.egos ?? [], loadout, run: ctxRun })
    // Only the swaps this shop still has room for.
    // Less Skill Replacements for Sinners this shop didn't offer.
    const moves = shopMoves(ctx, shopRanked, enhanced, shopAvailable, plans, { superShop: isSuperShop })
      .filter((m) => { const id = missingId(m); return !(id?.startsWith('sinner:') && missingHere.has(id)) })
    return limitSwaps(moves, shopSwapsLeft)
  }, [tab, teamIdentities, deployed, swaps, ctx, loadout, ctxRun, shopRanked, enhanced, shopAvailable, missingHere, isSuperShop, shopSwapsLeft])
  // The list of what didn't show up, with names, to put back.
  const missingList = [...missingHere].map((id) => {
    if (id.startsWith('gift:')) return { id, name: ctx.giftsById.get(id.slice(5))?.name ?? id.slice(5) }
    const who = teamIdentities.find((i) => i.id === id.slice(7))
    return { id, name: who ? `${who.sinner}'s skill swap` : 'a skill swap' }
  })
  // Refreshing the shop, on the overview and the Buy tab (one set of counts, kept in ShopRefresh).
  const refreshProps = {
    ctx, ranked: shopRanked, availableNow: shopAvailable, buffs: prerun.buffs, superShop: superShop && run.difficulty !== 'normal',
    // What a gift must be worth to refresh for: the spare bar while you have more Cost than later
    // floors are likely to need (costsave.ts `keep`), else the save bar.
    onSpend: spend, saveBar: saveAdv
      ? (shopCost !== null && shopCost > saveAdv.keep ? saveAdv.spareBar : saveAdv.bar) - saveAdv.meterBonus : undefined,
  }
  // Fusing on the overview: free, so it comes first (recipes you can make, the best random fusions).
  const focusKey = focus.map((f) => f.keyword).join('|')
  const focusKeywords = useMemo(() => (focusKey ? focusKey.split('|') : []), [focusKey])
  const shopFusionAdvice = useMemo(() => (tab !== 'shophome' ? { recipes: [], ideas: [] }
    : shopFusions(ctx, owned, focusKeywords, currentPack ?? null, superShop && run.difficulty !== 'normal', fuseOdds)),
  [tab, ctx, owned, focusKeywords, currentPack, superShop, run.difficulty, fuseOdds])
  // The last move marked done on the overview, with what it changed, so it can be undone.
  const [lastMove, setLastMove] = useState<{ move: ShopMove; owned: string[]; enhanced: Record<string, number>; swaps: SwapState; cost: number | null; shopSwaps: ShopSwapsDone; meter: SuperMeter; bought: typeof rollBought } | null>(null)
  const undoMove = () => {
    if (!lastMove) return
    setOwned(lastMove.owned); setEnhanced(lastMove.enhanced); setSwaps(lastMove.swaps); setShopSwaps(lastMove.shopSwaps); setSuperMeter(lastMove.meter); setRollBought(lastMove.bought)
    if (lastMove.cost !== shopCost) {
      setShopCost(lastMove.cost)
      setCostLog((l) => l.slice(1))
    }
    setLastMove(null)
  }
  const doMove = (m: ShopMove) => {
    setLastMove({ move: m, owned, enhanced, swaps, cost: shopCost, shopSwaps, meter: superMeter, bought: rollBought })
    if (m.kind === 'buy') buy(m.gift!.id)
    else if (m.kind === 'fuse') {
      let next = owned
      for (const g of m.uses ?? []) next = removeOne(next, g.id)
      addOwned(addGift(next, m.gift!.id, m.gift!.tier))
    }
    else if (m.kind === 'enhance') shopSetEnhanced({ ...enhanced, [m.gift!.id]: m.to! })
    else {
      const log = { ...(swaps[m.identity!.id] ?? {}) }
      log[m.swap!] = (log[m.swap!] ?? 0) + 1
      shopSetSwaps({ ...swaps, [m.identity!.id]: log }, m.pick ? 'search' : 'random')
    }
  }
  const ownedGifts = useMemo(() => [...ctx.owned].map((id) => ctx.giftsById.get(id)).filter((g): g is Gift => !!g), [ctx])

  // Cost to leave each floor with, from the Starlight buffs you took (Cumulating Starcloud).
  const keepCost = useMemo(() => starcloudKeep(prerun.buffs, run), [prerun.buffs, run])
  // The rest of what they do at shops and on entering floors (lib/buffeffects.ts).
  const ownedTiers = useMemo(() => owned.map((id) => ctx.giftsById.get(id)?.tier ?? 0), [owned, ctx.giftsById])
  const shopBuffs = useMemo(() => ({ freeRefreshes: freeRefreshes(prerun.buffs), onEntry: shopTierCost(prerun.buffs, ownedTiers)?.cost }),
    [prerun.buffs, ownedTiers])
  const shopBuffNotes = useMemo(() => shopNotes(prerun.buffs, run.floor ?? 1, ownedTiers), [prerun.buffs, run.floor, ownedTiers])
  const floorBuffNotes = useMemo(() => (run.floor === null ? [] : floorNotes(prerun.buffs, run.floor, prerun.keyword)),
    [prerun.buffs, run.floor, prerun.keyword])
  // A rare find (Wealth, a hidden pack's gift…) gets a celebration when you add it by hand: picking
  // a reward, buying, fusing, an event. Not for sync, backups, the demo team or screenshot imports.
  const [celebrate, setCelebrate] = usePersistentState<boolean>('limbussite.celebrate.v1', true)
  const [rare, setRare] = useState<Party | null>(null)
  const closeRare = useCallback(() => setRare(null), [setRare])
  const addOwned = (next: string[] | ((o: string[]) => string[])) => {
    const after = typeof next === 'function' ? next(owned) : next
    if (celebrate) {
      const before = new Set(owned)
      const found = rareFind(after.filter((id) => !before.has(id)), ctx, packsForGift)
      if (found) setRare(partyOf(found))
    }
    setOwned(after)
  }
  const addMany = (ids: string[]) => addOwned((o) => ids.reduce((acc, id) => addGift(acc, id, ctx.giftsById.get(id)?.tier ?? null), o))
  // Once-a-run buff rewards (Perfected Possibility's Vestiges): added once, with Undo.
  const claimBuffGifts = (key: string, ids: string[], on: boolean) => {
    if (on) addMany(ids)
    else setOwned(ids.reduce((acc, id) => removeOne(acc, id), owned))
    setPrerun((p) => ({ ...p, claimed: on ? [...(p.claimed ?? []), key] : (p.claimed ?? []).filter((k) => k !== key) }))
  }
  const floorBuffBox = (
    <BuffNotes title={`Your Starlight buffs on floor ${run.floor}`} notes={floorBuffNotes} giftsById={ctx.giftsById} owned={owned} onAdd={addMany}
      claimed={prerun.claimed ?? []} onClaim={claimBuffGifts} />
  )
  const own = (id: string) => addOwned((o) => addGift(o, id, ctx.giftsById.get(id)?.tier ?? null))
  // At the shop, a gift added to Gifts you have was bought there (Finley, 2026-11-19): its price comes
  // off the Cost. Taking one back that was added here gives the price back; other removals (sold,
  // a mistake from earlier) don't touch the Cost.
  const boughtHere = useRef<{ floor: number | null; ids: string[] }>({ floor: null, ids: [] })
  const shopOwnedChange = (next: string[]) => {
    if (boughtHere.current.floor !== run.floor) boughtHere.current = { floor: run.floor, ids: [] }
    const count = (list: string[], id: string) => list.filter((x) => x === id).length
    for (const id of new Set([...owned, ...next])) {
      const g = ctx.giftsById.get(id)
      if (!g || isVestige(id)) continue
      const d = count(next, id) - count(owned, id)
      if (d > 0) {
        spend(shopPrices.gift(g) ?? 0, `Bought ${g.name}`)
        boughtHere.current.ids.push(id)
        countBuy(1)
      } else if (d < 0 && boughtHere.current.ids.includes(id)) {
        spend(-(shopPrices.gift(g) ?? 0), `${g.name} taken back`)
        countBuy(-1)
        boughtHere.current.ids = boughtHere.current.ids.filter((x) => x !== id)
      }
    }
    addOwned(next)
  }

  if (home) {
    return (
      <>
        <Welcome equipped={equipped} art={art} hasTeam={order.length > 0}
          counts={{ gifts: gameData.gifts.length, packs: gameData.themePacks.length, events: (gameData.events ?? []).length, identities: gameData.identities.length }}
          onDemo={loadDemo} onBuild={() => (setupState === null && unconfigured ? openSetup() : leaveHome(run.floor !== null ? 'team' : 'start'))}
          onContinue={() => leaveHome(tab)}
          onTour={startTour}
          onOpenData={() => setDataOpen(true)} />
        {syncDialogs}
      </>
    )
  }

  if (setupOpen) {
    return (
      <>
        <SetupWizard identities={gameData.identities} stored={myIdentities} onIdentitiesChange={setMyIdentities} art={art}
          egos={gameData.egos ?? []} storedEgos={myEgos} onEgosChange={setMyEgos}
          hasTeam={order.length > 0} onOpenData={() => setDataOpen(true)}
          onSkip={() => { if (setupState === null) setSetupState('skipped'); leaveHome('team') }}
          onFinish={(to) => { setSetupState('done'); if (to === 'demo') loadDemo(); else leaveHome('team') }} />
        {syncDialogs}
      </>
    )
  }

  // A new team needs a starting order; after that, only suggestions.
  const buildFor = (focus: Parameters<typeof buildTeam>[1], ownedOnly: boolean) => {
    const built = buildTeam(gameData, focus, ownedOnly && markedIds ? ownedIds : undefined, tiers)
    setTeam(built.team)
    const ids = SINNERS.map((s) => identitiesById.get(built.team[s] ?? '') ?? equipped[s])
    setSelection(suggestOrder(gameData, ids, deployed, owned, tiers).order)
  }
  const clearRun = () => {
    // Run data only: the team, E.G.O, saved lineups and settings stay.
    setOwned([])
    setEnhanced({})
    // Skill swaps only last the run (Finley: they were still there after clearing it).
    setSwaps({})
    setPrerun({ ...EMPTY_PRERUN, starlight: prerun.starlight, bonus: prerun.bonus ?? null })
    setOffered([])
    setDismissed([])
    setSuperShop(false)
    setShopSwaps(NO_SHOP_SWAPS)
    setSuperMeter({ floor: null, pct: null })
    setShopMissing({ floor: null, ids: [] })
    setAdversity((a) => ({ ...a, taken: [] }))
    setShopCost(null)
    setCostAsked(null)
    setRun({ ...run, floor: null, pack: null, visited: {} })
  }
  /** Finishing the run clears it for the next one (Finley, 2026-11-19: gifts shouldn't carry over),
   *  with an Undo on the banner in case it was pressed by mistake. */
  const finishRun = () => {
    const before = { owned, enhanced, swaps, prerun, offered, dismissed, superShop, adversity, run, shopCost, shopSwaps: storedShopSwaps, superMeter, shopMissing }
    clearRun()
    setLastRunTab(null)
    // A cleared run gets confetti (with "Celebrate" on in Settings); its banner says it, so no second one.
    if (celebrate) setRare(runParty(run, new Set(owned.filter((id) => !isVestige(id))).size))
    else setCleared((c) => ({ key: (c?.key ?? 0) + 1, title: 'Run cleared', sub: 'Gifts and skill swaps are reset for your next run' }))
    setFinishUndo((u) => ({
      key: (u?.key ?? 0) + 1,
      undo: () => {
        setOwned(before.owned); setEnhanced(before.enhanced); setSwaps(before.swaps); setPrerun(before.prerun)
        setOffered(before.offered); setDismissed(before.dismissed); setSuperShop(before.superShop)
        setAdversity(before.adversity); setRun(before.run); setShopCost(before.shopCost); setShopSwaps(before.shopSwaps)
        setSuperMeter(before.superMeter); setShopMissing(before.shopMissing)
      },
    }))
  }
  const formation = (
    <FormationBar selection={order} equipped={equipped} deployed={deployed} minDeployed={5} maxDeployed={7}
      suggested={suggestedTo} suggestionCount={suggestions.length} art={art}
      onSelectionChange={setSelection}
      onDeployedChange={setDeployed} onOpenTeam={() => setTab('team')} />
  )
  const lineupStrip = (
    <>
      <LineupTools presets={presets} onPresetsChange={setPresets} activeId={activePreset} onActiveChange={setActivePreset}
        current={currentTeam} selection={order} identities={gameData.identities}
        onApply={applyLineup}
        onManage={() => setManaging(true)} />
      {formation}
    </>
  )
  const subNav = SUB_TABS[stage] && (
    <nav className="tabs sub-tabs" role="tablist" aria-label={STAGES.find((x) => x.id === stage)?.label}>
      {SUB_TABS[stage]!.map((t) => (
        <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'tab active' : 'tab'}
          onClick={() => setTab(t.id)}>{t.label}</button>
      ))}
    </nav>
  )

  // Regular or Super Shop, at the top of every shop page on Hard (Finley, 2026-12-18: make it easier
  // to switch). It changes how many gifts the shop shows, the skill swaps it allows and fusion slots.
  const shopKind = run.difficulty !== 'normal' && (
    <div className="shop-kind" role="group" aria-label="Which shop is this?">
      <span className="shop-kind-label small">This shop is</span>
      <button className={`chip-btn${superShop ? '' : ' on'}`} aria-pressed={!superShop} onClick={() => setSuperShop(false)}>Regular</button>
      <button className={`chip-btn shop-kind-super${superShop ? ' on' : ''}`} aria-pressed={superShop} onClick={() => setSuperShop(true)}>★ Super Shop</button>
      <span className="muted small">{superShop ? '7 gifts, 2 Sinners to swap + ID Skill Search, 5-slot fusion' : 'Super Shops: the shop screen says so at the top'}</span>
    </div>
  )

  // The Boss screen: the floor's boss event, if the wiki has one (others on request).
  const bossEvents = stage === 'boss' && currentPack ? eventsForPack(gameData.events ?? [], currentPack).filter((e) => e.boss) : []
  // Next phase: through the floor, then on to the next one.
  const hasShop = currentPack?.layout?.shop !== false
  const toTop = () => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' })
  // The Run button: back to where you were in the run, or the start questions if there's no run.
  const openRun = () => {
    if (run.floor === null) { setTab('start'); return }
    if (lastRunTab) setTab(lastRunTab)
    else openStage(run.pack ? 'fights' : 'packs')
  }
  const backToRun = { label: 'Back to the run', sub: `Floor ${run.floor}`, go: () => { openRun(); toTop() } }
  const adversities = hasAdversities(run)
  /** On to the next floor (after the boss, or after choosing adversities). */
  const floorCleared = (f: number) => ({ label: `Floor ${f} cleared`, sub: `On to floor ${f + 1}`, go: () => {
    setRun(withFloor(run, f + 1))
    setOffered([])
    // Each floor's shop is rolled anew: a Super Shop doesn't carry over.
    setSuperShop(false)
    setBossSearch(false)
    setCleared((c) => ({ key: (c?.key ?? 0) + 1, title: `Floor ${f} cleared`, sub: `Floor ${f + 1} of ${run.floors}` }))
    openStage('packs')
    toTop()
  } })
  const next: { label: string; sub?: string; go: () => void } | null = (() => {
    const f = run.floor
    switch (tab) {
      case 'team': case 'identities': case 'settings':
        if (buildingForRun) return { label: 'Use this lineup', sub: 'Back to the run setup', go: () => { setBuildingForRun(false); setTab('start'); toTop() } }
        return f === null
          ? { label: 'Start a run', sub: 'Pick a lineup and difficulty', go: () => { setTab('start'); toTop() } }
          : backToRun
      case 'start':
        return { label: 'Next: Before the run', sub: 'Starlight buffs and starting gifts', go: () => { setTab('prerun'); toTop() } }
      case 'prerun': return f === null
        ? { label: 'Start the run', sub: 'Floor 1: pick a pack', go: () => { setRun(withFloor(run, 1)); setAdversity((a) => ({ ...a, taken: [] })); setPrerun((p) => ({ ...p, claimed: [] })); setLastRunTab(null); openStage('packs'); toTop() } }
        : backToRun
    }
    switch (stage) {
      case 'packs': return { label: 'Next: Fights & events', sub: currentPack ? currentPack.name : 'Pick your pack in the bar first',
        go: () => { openStage('fights'); toTop() } }
      case 'fights': return hasShop
        ? { label: 'Next: Shop', go: () => { openStage('shop'); toTop() } }
        : { label: 'Next: Boss', sub: `${currentPack!.name} has no shop`, go: () => { openStage('boss'); toTop() } }
      case 'shop': return { label: 'Next: Boss', go: () => { openStage('boss'); toTop() } }
      case 'boss':
        if (f === null) return { label: 'Start a run', go: () => { setTab('start'); toTop() } }
        // EXTREME floors 10–14: the floor's adversities come before the next floor (Parallel Superposition).
        if (adversities && f >= FIRST_OFFER && f < run.floors) return { label: 'Next: Adversities', sub: `Floor ${f}'s offer`, go: () => { openStage('adversity'); toTop() } }
        if (f < run.floors) return floorCleared(f)
        return { label: 'Finish the run', sub: `Floor ${f} was the last`, go: () => {
          finishRun()
          openStage('home')
          toTop()
        } }
      case 'adversity':
        if (f === null) return { label: 'Start a run', sub: 'Pick a lineup and difficulty', go: () => { setTab('start'); toTop() } }
        if (f >= FIRST_OFFER && f < run.floors) return floorCleared(f)
        return backToRun
      default: return null
    }
  })()
  const focusLine = <TeamFocus focus={focus} traits={traitsOnTeam} size={ctx.profile.size} deployedOnly={order.length > deployed} deployed={deployed}
    onOpenTeam={() => setTab('team')} />

  const dataNote = (
    <>
      {gameData.gifts.length} gifts · {gameData.themePacks.length} theme packs · {gameData.identities.length} identities · {(gameData.events ?? []).length} events · data from the{' '}
      <a href="https://limbuscompany.wiki.gg/" target="_blank" rel="noreferrer">Limbus Company Wiki</a>
      {gameData.generatedAt && <>, {new Date(gameData.generatedAt).toLocaleDateString()}</>}, under{' '}
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a> (reformatted for this site).
      {' '}A fan project, not affiliated with Project Moon; game names and images are Project Moon's.
    </>
  )
  const inRun = run.floor !== null
  const runStage = stage === 'packs' || stage === 'fights' || stage === 'shop' || stage === 'boss' || stage === 'adversity' || stage === 'yourgifts'
  const homeSub = (
    <nav className="tabs sub-tabs home-tabs" role="tablist" aria-label="Home">
      {SUB_TABS.home!.map((t) => (
        <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'tab active' : 'tab'}
          data-tour={`tab-${t.id}`} onClick={() => setTab(t.id)}>{t.label}</button>
      ))}
    </nav>
  )
  const startStep = START_STEPS.findIndex((x) => x.id === tab)

  return (
    <FeedbackProvider screen={route ? `gift page: ${route.id}` : `${tab} (${stage})`} look={lookups} giftsById={ctx.giftsById} dataVersion={gameData.generatedAt ?? 'unknown'}>
    <div className="app">
      <header className="top">
        <button className="top-home" data-tour="title" onClick={() => { leaveRoute(); setHome(true); window.scrollTo(0, 0) }} title="Back to the home page">
          <h1>GesellschaftMD</h1>
          <p className="sub">Mirror Dungeon planner</p>
        </button>
        <nav className="main-nav" aria-label="Main">
          <button className={`main-nav-btn${stage === 'home' && !route ? ' on' : ''}`} aria-current={stage === 'home' && !route ? 'page' : undefined}
            data-tour="home-nav" onClick={() => { leaveRoute(); setBuildingForRun(false); openStage('home') }}>
            <b>Home</b><small>Team, identities, settings</small>
          </button>
          <button className={`main-nav-btn${stage === 'rankings' || route ? ' on' : ''}`} aria-current={stage === 'rankings' && !route ? 'page' : undefined}
            data-tour="rankings-nav" onClick={() => { leaveRoute(); setBuildingForRun(false); openStage('rankings') }}>
            <b>Rankings</b><small>Best gifts and identities</small>
          </button>
          <button className={`main-nav-btn run${(stage === 'start' || runStage) && !route ? ' on' : ''}${inRun ? ' live' : ''}`}
            aria-current={(stage === 'start' || runStage) && !route ? 'page' : undefined}
            data-tour="run-nav" onClick={() => { leaveRoute(); setBuildingForRun(false); openRun() }}>
            <b>{inRun ? 'Your run' : 'Start a run'}</b>
            <small>{inRun ? `Floor ${run.floor} of ${run.floors}${currentPack ? ` · ${currentPack.name}` : ''}` : 'Lineup, Starlight, first gifts'}</small>
          </button>
        </nav>
        <div className="top-right">
          <FeedbackButton />
          <span data-tour="sync"><SyncButton onOpen={() => setDataOpen(true)} /></span>
        </div>
      </header>
      <SyncLoadingBar />
      {!dataOpen && <SyncProblemBar onOpen={() => setDataOpen(true)} />}
      {syncDialogs}
      {rare && <Celebration key={rare.seed + rare.sub} party={rare} onDone={closeRare} />}
      {touring && <Tour steps={TOUR} onOpenTab={(t) => { setBuildingForRun(false); setTab(t) }} onClose={() => { setTouring(false); setTab('team'); window.scrollTo(0, 0) }} />}

      {managing && (
        <Dialog title="Saved lineups" onClose={() => setManaging(false)}>
          <PresetBox presets={presets} onPresetsChange={setPresets} activeId={activePreset} onActiveChange={setActivePreset}
            current={currentTeam} selection={order} onApply={applyLineup} identities={gameData.identities} art={art} />
        </Dialog>
      )}
      {!route && stage === 'shop' && run.floor !== null && costAsked !== run.floor && (
        <Dialog title={`Floor ${run.floor} shop: how much Cost do you have?`} onClose={() => setCostAsked(run.floor)}>
          <CostAsk last={shopCost} onSkip={() => setCostAsked(run.floor)}
            onSet={(c) => { setShopCost(c); setCostLog([]); setCostAsked(run.floor) }} />
        </Dialog>
      )}
      {runOpen && (
        <Dialog title="Run settings" onClose={() => setRunOpen(false)}>
          <RunPanel run={run} onChange={setRun} packs={gameData.themePacks} ranked={rankedGifts} ctx={ctx} showCost={false}
            onClearRun={clearRun} />
        </Dialog>
      )}
      {importOpen && (
        <Dialog title="Import gifts from screenshots" wide onClose={() => setImportOpen(false)}>
          <ImportTab gifts={gameData.gifts} owned={owned} onOwnedChange={setOwned} />
        </Dialog>
      )}
      {giftsOpen && (
        <Dialog title="Gifts you have" onClose={() => setGiftsOpen(false)}>
          <OwnedGifts gifts={gameData.gifts} owned={owned} onChange={addOwned} />
          <p className="small"><button className="link-btn" onClick={() => { setGiftsOpen(false); setImportOpen(true) }}>
            Import gifts from a screenshot →</button></p>
        </Dialog>
      )}

      {route?.kind === 'gift' ? (
        <GiftPage id={route.id} data={gameData} giftsById={ctx.giftsById} packsForGift={packsForGift} owned={ctx.owned}
          forTeam={routeGiftForTeam} hasTeam={teamIdentities.length > 0}
          onBack={() => { navigate(null); setTab('rank-gifts') }}
          onOpenTeam={() => { navigate(null); setTab('team') }} />
      ) : (
      <>
      {stage === 'home' && homeSub}
      {stage === 'rankings' && (
        <nav className="tabs sub-tabs home-tabs" role="tablist" aria-label="Rankings">
          {SUB_TABS.rankings!.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'tab active' : 'tab'}
              data-tour={`tab-${t.id}`} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </nav>
      )}
      {stage === 'home' && buildingForRun && (
        <div className="building-banner">
          <span><b>Setting up a lineup for your run.</b> Pick identities and the deployment order, then use it.</span>
          <span className="building-banner-btns">
            <button className="btn primary small-btn" onClick={() => { setBuildingForRun(false); setTab('start') }}>Use this lineup</button>
            <button className="link-btn" onClick={() => { setBuildingForRun(false); setTab('start') }}>Cancel</button>
          </span>
        </div>
      )}
      {stage === 'home' && inRun && !buildingForRun && tab === 'team' && (
        <p className="hint home-run-note">
          You're on floor {run.floor} of a run: changes to your team here change the team the run is planned for.
        </p>
      )}

      {stage === 'start' && (
        <nav className="start-steps" aria-label="Starting a run">
          {START_STEPS.map((x, k) => (
            <button key={x.id} className={`start-step${k === startStep ? ' on' : ''}${k < startStep ? ' done' : ''}`}
              aria-current={k === startStep ? 'step' : undefined} onClick={() => setTab(x.id)}>
              <span className="start-step-n">{k < startStep ? '✓' : k + 1}</span>{x.label}
            </button>
          ))}
          <span className={`start-step${inRun ? ' done' : ' later'}`}>
            <span className="start-step-n">{inRun ? '✓' : 3}</span>{inRun ? `In the run: floor ${run.floor}` : 'Floor 1: pick a pack'}
          </span>
          {inRun && <button className="link-btn start-back" onClick={openRun}>← Back to the run</button>}
        </nav>
      )}

      {runStage && (
        <>
          <RunBar run={run} onChange={setRun} packs={gameData.themePacks} giftCount={owned.length}
            onOpenSettings={() => setRunOpen(true)} onOpenGifts={stage === 'shop' ? undefined : () => setGiftsOpen(true)}
            onImport={stage === 'yourgifts' ? undefined : () => setImportOpen(true)}
            onOpenSetup={() => setTab('start')} onStart={() => setTab('start')} />
          <StageNav stage={stage as RunStage | 'yourgifts'} lastRun={lastRunTab ? STAGE_OF[lastRunTab] as RunStage : null} inRun={inRun} floor={run.floor}
            noShop={!hasShop ? currentPack?.name ?? null : null} adversities={adversities} onOpen={openStage} />
        </>
      )}


      <div role="tabpanel" key={stage === 'home' || stage === 'start' || stage === 'rankings' || stage === 'yourgifts' ? tab : stage} className={`phase phase-${direction}`}>
        {tab === 'team' && (
          <>
            {lineupStrip}
            <TeamTab
              identities={gameData.identities} equipped={equipped} selection={order} deployed={deployed}
              art={art} onArtChange={setArt}
              egos={gameData.egos ?? []} loadout={loadout} onLoadoutChange={setLoadout} battle={ctx.battle}
              gifts={gameData.gifts} owned={ctx.owned}
              suggestions={suggestions} info={lineup.info}
              dismissedCount={lineup.suggestions.length - suggestions.length}
              onApply={(sug) => setSelection(moveTo(order, sug.sinner, sug.to))}
              onDismiss={(sug) => setDismissed((d) => [...d, sug.id])}
              onRestoreDismissed={() => setDismissed([])}
              onToggle={(s) => setSelection(order.includes(s) ? order.filter((x) => x !== s) : [...order, s])}
              onEquip={(s, id) => setTeam({ ...team, [s]: id })}
              onClear={() => setSelection([])}
              onSelectAll={() => setSelection([...order, ...SINNERS.filter((s) => !order.includes(s))])}
              onDeployedChange={setDeployed}
              ownedCount={ownedIds.size}
              onOpenMyIdentities={() => setTab('identities')}
              ownedIdentities={markedIds ? ownedIds : null} ownedEgos={ownedEgoIds} ownedTeams={ownedTeams}
              onBuild={(focus, ownedOnly) => buildFor(focus, ownedOnly)}
              onBuildOwned={(focus) => buildFor(focus, true)}
            />
          </>
        )}
        {(tab === 'rank-gifts' || tab === 'rank-ids' || tab === 'rank-egos') && (
          <RankingsPage view={tab === 'rank-gifts' ? 'gifts' : tab === 'rank-egos' ? 'egos' : 'identities'} data={gameData} ownedIdentities={ownedIds}
            hasMarked={markedIds} ownedEgos={ownedEgoIds} art={art} onOpenMyIdentities={() => setTab('identities')} />
        )}
        {tab === 'identities' && (
          <MyCollection identities={gameData.identities} storedIdentities={myIdentities} onIdentitiesChange={setMyIdentities}
            egos={gameData.egos ?? []} storedEgos={myEgos} onEgosChange={setMyEgos} art={art} onOpenData={() => setDataOpen(true)} />
        )}
        {tab === 'settings' && (
          <SettingsPage celebrate={celebrate} onCelebrateChange={setCelebrate}
            onPreviewCelebration={(style) => {
              if (style === 'confetti') { setRare(runParty(run)); return }
              const g = gameData.gifts.find((x) => (style === 'coins' ? rareStyle(x) === 'coins' : (x.tier ?? 0) >= 6 && rareStyle(x) === 'stars'))
              if (g) setRare(partyOf({ gift: g, style, why: 'A preview: this shows when you get a gift only luck gives.' }))
            }}
            art={art} onArtChange={setArt} onOpenData={() => setDataOpen(true)} onSetup={openSetup}
            onTour={() => { setTab('team'); setTouring(true) }} dataNote={dataNote} />
        )}

        {tab === 'start' && (
          <StartRun presets={presets} activeId={activePreset} current={currentTeam} selection={order} deployed={deployed}
            identities={gameData.identities} art={art} run={run} onRunChange={setRun}
            onUse={useLineupForRun}
            onUseCurrent={() => setActivePreset(presets.find((p) => presetMatches(p, currentTeam, order))?.id ?? null)}
            onNewLineup={() => {
              keepCurrent()
              setTeam({})
              setSelection([])
              setActivePreset(null)
              setBuildingForRun(true)
              setTab('team')
              toTop()
            }}
            onEditTeam={() => { setBuildingForRun(true); setTab('team'); toTop() }} />
        )}

        {tab === 'prerun' && (
          <div className="stage-main">
            {focusLine}
            {adversities && (
              <p className="panel hint adv-prerun">
                This EXTREME run offers <b>adversities</b> after floors 10–14: extra Starlight and Projection Rate for a harder run.{' '}
                <button className="link-btn" onClick={() => { setTab('adversity'); toTop() }}>See which to take with your team →</button>
              </p>
            )}
            <PreRunTab ctx={ctx} packsForGift={packsForGift} rebuild={rebuildCtx} state={prerun} onStateChange={setPrerun}
              onOwn={own} inRun={run.floor !== null} />
          </div>
        )}

        {tab === 'packs' && (
          <div className="stage-main">
            {floorBuffBox}
            {focusLine}
            <PackList advice={packAdvice} events={packEvents} allPacks={gameData.themePacks} ranked={rankedPacks}
              offered={offered.filter((id) => packsById.has(id))} onOfferedChange={setOffered}
              run={run} onPickPack={(id) => {
                setRun(withPack(run, id))
                // Picking a pack moves on to its fights (Finley, 2026-11-23); you can still come back.
                if (id) { openStage('fights'); toTop() }
              }}
              packsForGift={packsForGift} giftsById={ctx.giftsById} owned={ctx.owned} />
          </div>
        )}

        {stage === 'shop' && (
          <div className="layout">
            <aside className="side">
              <CostNow cost={shopCost} onChange={setShopCost} log={costLog} discounts={shopPrices.discounts} />
              <section className="panel"><CostBox run={run} ranked={rankedGifts} ctx={ctx} keep={keepCost} buffs={shopBuffs} start={startingCost(prerun.buffs)} /></section>
              {/* On the Fuse page a gift added here is free (Finley, 2026-11-23): the bonus gift a fusion
                  gives with Chance Comet. Everywhere else at the shop it counts as bought. */}
              <OwnedGifts gifts={gameData.gifts} owned={owned} onChange={tab === 'fusion' ? addOwned : shopOwnedChange}
                hint={tab === 'fusion'
                  ? 'On the Fuse page, a gift you add here is free: use it for a bonus gift from fusing (Chance Comet). To buy a gift, add it on another shop page.'
                  : 'At the shop, a gift you add here counts as bought: its price comes off your Cost.'} />
            </aside>
            <main className="main">
              <BuffNotes title="Your Starlight buffs at this shop" notes={shopBuffNotes} giftsById={ctx.giftsById} owned={owned} onAdd={addMany} />
              {tab !== 'shophome' && <ShopAdvice ctx={ctx} ranked={shopRanked} levels={enhanced} availableNow={shopAvailable} tab={tab} onOpen={setTab} keep={keepCost} cost={shopCost} />}
              {shopKind}
              {subNav}
              {tab === 'shophome' && (
                <ShopOverview moves={shopOverview} hasTeam={teamIdentities.length > 0} hasGifts={owned.length > 0} keep={keepCost}
                  floorsLeft={floorsWeight(run).floorsLeft} onOpen={setTab} onOpenTeam={() => setTab('team')} onDone={doMove}
                  justDone={lastMove?.move ?? null} onUndo={undoMove} cost={shopCost} onCostChange={setShopCost}
                  fusions={shopFusionAdvice} swapsDone={shopSwaps} swapsLeft={shopSwapsLeft}
                  boughtThisRoll={boughtThisRoll} missing={missingList} onMissing={(m) => { const id = missingId(m); if (id) setMissing(id, true) }} onPutBack={(id) => setMissing(id, false)}
                  save={saveAdv} meterEntered={meterEntered} onMeterChange={(pct) => setSuperMeter({ floor: run.floor, pct, spent: 0 })}
                  refresh={refreshProps} />
              )}
              {tab === 'gifts' && (
                <>
                  {focusLine}
                  <PlanPanel ctx={ctx} ranked={rankedGifts} packsForGift={packsForGift} onOwn={buy} prices={shopPrices} />
                  {/* The same refresh advice as the overview, where you're looking at the gifts (Finley, 2026-11-24). */}
                  <ShopRefresh {...refreshProps} moves={shopOverview} cost={shopCost} />
                  <MissingLine items={missingList.filter((x) => x.id.startsWith('gift:'))} onPutBack={(id) => setMissing(id, false)} />
                  <GiftList ranked={shopRanked} packsForGift={packsForGift} packs={gameData.themePacks} availableNow={shopAvailable}
                    teamKeywords={focus.map((f) => f.keyword)} initialFilter={run.floor === null ? 'team' : 'now'}
                    onOwn={buy} prices={shopPrices} giftsById={ctx.giftsById} owned={ctx.owned} />
                </>
              )}
              {tab === 'fusion' && (
                <FusionTab ctx={ctx} owned={owned} onOwnedChange={addOwned} run={run} pack={currentPack}
                  teamKeywords={focus.map((f) => f.keyword)} packsForGift={packsForGift}
                  superShop={superShop} onSuperShopChange={setSuperShop} odds={fuseOdds} onOddsChange={setFuseOdds} />
              )}
              {tab === 'upgrades' && <UpgradesTab ctx={ctx} levels={enhanced} onLevelsChange={shopSetEnhanced} ranked={rankedGifts} keep={keepCost}
                cost={shopCost} onCostChange={setShopCost} />}
              {tab === 'skills' && (
                <SkillsTab team={teamIdentities.slice(0, deployed)} backups={teamIdentities.slice(deployed)} swaps={swaps} onSwapsChange={shopSetSwaps} superShop={isSuperShop} swapsLeft={shopSwapsLeft}
                  notOffered={missingHere} onNotOffered={(id, on) => setMissing(`sinner:${id}`, on)} owned={ownedGifts} art={art}
                  egos={gameData.egos ?? []} loadout={loadout} run={ctxRun} battle={ctx.battle} onOpenTeam={() => setTab('team')} />
              )}
            </main>
          </div>
        )}

        {stage === 'fights' && (
          <div className="stage-main">
            {currentPackScore ? (
              <CurrentPack pack={currentPackScore} events={currentPackEvents} floor={run.floor}
                packsForGift={packsForGift} giftsById={ctx.giftsById} owned={ctx.owned} onChange={() => { openStage('packs'); toTop() }} />
            ) : (
              <p className="panel current-pack-none">
                Pick this floor's theme pack to see which of its "?" events to go for and the gifts it has for your team.{' '}
                <button className="link-btn" onClick={() => { openStage('packs'); toTop() }}>Pick a pack</button>
              </p>
            )}
            <HiddenStageCard ctx={ctx} packId={currentPack?.id} onStrugglingChange={(v) => setRun({ ...run, struggling: v })} />
            {floorBuffBox}
            {formation}
            {/* After a fight the reward card's gift is random (no choice to compare), so this screen
                is for adding what you got, and the "?" events. */}
            <PickupBox gifts={gameData.gifts} owned={owned} onChange={addOwned} onImport={() => setImportOpen(true)} />
            <EventsTab ctx={ctx} events={gameData.events ?? []} team={eventTeam} pack={currentPack}
              owned={owned} onOwnedChange={addOwned} />
          </div>
        )}

        {stage === 'boss' && (
          <div className="stage-main">
            {formation}
            {bossEvents.length > 0 || bossSearch ? (
              <EventsTab kind="boss" ctx={ctx} events={gameData.events ?? []} team={eventTeam} pack={currentPack}
                owned={owned} onOwnedChange={addOwned} />
            ) : (
              <p className="panel boss-note">
                {currentPack ? <>No boss event is known for <b>{currentPack.name}</b>: just fight it.</> : 'Pick the floor\'s pack in the bar above to see if its boss has an event.'}{' '}
                <button className="link-btn" onClick={() => setBossSearch(true)}>Look up a boss event</button>
              </p>
            )}
            <RewardPicker key={`${run.floor}-${run.pack}`} ctx={ctx} gifts={gameData.gifts} owned={owned} onOwnedChange={addOwned}
              preset={currentPack?.clear_rewards ?? []} picks={run.difficulty === 'normal' ? 1 : 2}
              trials={run.difficulty !== 'normal' ? { floor: run.floor ?? 1 } : null}
              title={run.difficulty === 'normal' ? 'Boss reward gifts' : 'Boss reward: gifts and their trials'}
              hint={run.difficulty === 'normal'
                ? 'Each pack shows the gifts you can choose after its boss (on the pack select screen too). Add the ones offered and they\'re ranked for your team; you pick one. Then press the button below to go to the next floor.'
                : 'After the boss you pick two E.G.O gifts, and each brings a Mounting Trial that makes enemies stronger for the rest of the run. Add the gifts offered, set each one\'s trial, and the cards are ranked by what the gift is worth to your team against what its trial costs. Then press the button below to go to the next floor.'} />
            <PickupBox gifts={gameData.gifts} owned={owned} onChange={addOwned} onImport={() => setImportOpen(true)} />
          </div>
        )}

        {stage === 'adversity' && (
          <AdversityTab ctx={ctx} run={run} state={adversity} onStateChange={setAdversity} onRunChange={setRun}
            onOpenTeam={() => setTab('team')} />
        )}

        {stage === 'yourgifts' && (
          <div className="best-gifts">
            {/* One page (feedback, 2026-11-15): the ranked list, a check-any-gift bar always on screen,
                and screenshot import as a corner button. */}
            <div className="best-gifts-head">
              <h2>Gifts for your team</h2>
              <button className="btn small-btn" onClick={() => setImportOpen(true)}>Import from screenshots</button>
            </div>
            <EvaluateTab ctx={ctx} packsForGift={packsForGift} compact />
            <p className="muted small">
              Every gift ranked for your team and this run right now, wherever it comes from: shops, theme packs, events or fusing.
              It updates as your team, the gifts you have and the floor change. Open one to see why it ranks there and how to get it.
              For what to buy right now, use the Shop; for the best gifts for any team, see Rankings.
            </p>
            {focusLine}
            {reachable && reachable.length < rankedGifts.length && (
              <p className="muted small unreachable-note">
                {showUnreachable
                  ? <>Showing all gifts, including {rankedGifts.length - reachable.length} this run can't give.</>
                  : <>{rankedGifts.length - reachable.length} gifts this run can't give are hidden ({run.difficulty === 'extreme' ? 'EXTREME' : run.difficulty === 'hard' ? 'Hard' : 'Normal'}, {run.floors} floors
                    {run.floor !== null ? `, from floor ${run.floor}` : ''}): theme packs that don't show up on your floors, packs you've played, and fusions that need them.</>}
                {' '}<button className="link-btn" onClick={() => setShowUnreachable(!showUnreachable)}>{showUnreachable ? 'Hide them' : 'Show them'}</button>
              </p>
            )}
            <GiftList ranked={showUnreachable || !reachable ? rankedGifts : reachable} packsForGift={packsForGift} packs={gameData.themePacks} availableNow={availableNow}
              teamKeywords={focus.map((f) => f.keyword)} judge={judgeGift}
              onOwn={own} giftsById={ctx.giftsById} owned={ctx.owned} />
          </div>
        )}
      </div>

      {next && (
        <div className="next-phase-wrap">
          <button className={`next-phase${stage === 'boss' ? ' floor-clear' : ''}`} onClick={next.go}>
            <span className="next-text"><b>{next.label}</b>{next.sub && <small>{next.sub}</small>}</span>
            <span className="next-arrow" aria-hidden="true">→</span>
          </button>
        </div>
      )}
      </>
      )}
      {cleared && <ClearedToast key={`cleared-${cleared.key}`} title={cleared.title} sub={cleared.sub} onDone={() => setCleared(null)} />}
      {finishUndo && (
        <UndoBar key={`undo-${finishUndo.key}`} text="Run finished: your gifts were cleared for the next run." onDone={() => setFinishUndo(null)}
          onUndo={() => { finishUndo.undo(); setFinishUndo(null); setCleared(null); setRare(null); setTab('boss') }} />
      )}

      <footer className="foot">{dataNote}</footer>
    </div>
    </FeedbackProvider>
  )
}

/** Your team's keywords and affiliations in one line (Pick a pack, Shop > Buy). */
function TeamFocus({ focus, traits, size, deployedOnly, deployed, onOpenTeam }: {
  focus: { keyword: string; share: number; count: number }[]
  traits: [string, number][]
  size: number
  deployedOnly: boolean
  deployed: number
  onOpenTeam: () => void
}) {
  if (focus.length === 0 && traits.length === 0) {
    return (
      <p className="team-focus hint">
        <button className="link-btn" onClick={onOpenTeam}>Pick your team</button> to get recommendations: they're based on
        the status keywords your deployed sinners use and on gifts built for their affiliations.
      </p>
    )
  }
  return (
    <div className="team-focus" title={deployedOnly ? `Your deployed sinners (#1–#${deployed})` : undefined}>
      <span className="muted">Your team</span>
      {focus.map((f) => (
        <span key={f.keyword} className="team-focus-kw"><KeywordChip keyword={f.keyword} /> <span className="muted">{f.count}/{size}</span></span>
      ))}
      {traits.slice(0, 3).map(([t, n]) => <span key={t} className="trait">{t} ×{n}</span>)}
    </div>
  )
}

/** A modal panel (Saved lineups): closes on Escape, the ✕ or a click outside. */
function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="picker-backdrop" onClick={onClose}>
      <div className={`picker dialog${wide ? ' dialog-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="picker-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="picker-scroll dialog-body">{children}</div>
      </div>
    </div>
  )
}

/** "Floor 3 cleared": a short banner between floors. */
function ClearedToast({ title, sub, onDone }: { title: string; sub: string; onDone: () => void }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    const t = setTimeout(() => done.current(), reducedMotion() ? 1800 : 2400)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="cleared" role="status" onClick={onDone}>
      <div className="cleared-card">
        <span className="cleared-line" aria-hidden="true" />
        <b>{title}</b>
        <small>{sub}</small>
      </div>
    </div>
  )
}

/** A small bar at the bottom with an Undo, gone after a while (finishing a run clears it). */
function UndoBar({ text, onUndo, onDone }: { text: string; onUndo: () => void; onDone: () => void }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    const t = setTimeout(() => done.current(), 12000)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="undo-bar" role="status">
      <span>{text}</span>
      <button className="btn small-btn" onClick={onUndo}>Undo</button>
      <button className="icon-btn" aria-label="Dismiss" onClick={onDone}>✕</button>
    </div>
  )
}

function reducedMotion(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

/** The four screens of a floor as cards; earlier ones get a ✓ during a run. */
function StageNav({ stage, inRun, floor, noShop, adversities, lastRun, onOpen }: {
  stage: RunStage | 'yourgifts'
  inRun: boolean
  floor: number | null
  /** The floor's pack, when it has no shop. */
  noShop: string | null
  /** A 15-floor EXTREME run: show the Adversities step. */
  adversities: boolean
  /** The run step you were last on (for the ✓ marks while Best gifts is open). */
  lastRun: RunStage | null
  onOpen: (s: RunStage | 'yourgifts') => void
}) {
  const ref = useRef<HTMLElement>(null)
  // On a phone the cards scroll sideways: keep the current one in view.
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.stage.active')
    const nav = ref.current
    if (el && nav && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: el.offsetLeft - nav.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' })
  }, [stage])
  const steps = STAGES.filter((s) => s.id !== 'adversity' || adversities || stage === 'adversity')
  const here = steps.findIndex((s) => s.id === (stage === 'yourgifts' ? lastRun : stage))
  return (
    <nav className={`stages stages-${steps.length}`} role="tablist" aria-label="Where you are in the run" ref={ref}>
      {steps.map((s, k) => {
        const done = inRun && k < here && !(s.id === 'adversity' && (floor ?? 0) < FIRST_OFFER)
        const skipped = s.id === 'shop' && noShop !== null
        return (
          <button key={s.id} role="tab" aria-selected={stage === s.id}
            className={`stage${stage === s.id ? ' active' : ''}${done ? ' done' : ''}${skipped ? ' skipped' : ''}`}
            title={skipped ? `${noShop} has no shop` : undefined}
            onClick={() => onOpen(s.id)}>
            <span className="stage-n">{done ? '✓' : k + 1}</span>
            <span className="stage-text">
              <b>{s.label}
                {s.id === 'packs' && floor !== null && <span className="badge">F{floor}</span>}
                {s.id === 'adversity' && floor !== null && floor < FIRST_OFFER && <span className="badge muted-badge">F10+</span>}
                {skipped && <span className="badge muted-badge">none</span>}</b>
              <small>{s.hint}</small>
            </span>
          </button>
        )
      })}
      {/* Not a step: something to check at any point in the run (Finley, 2026-11-15). */}
      <span className="stages-sep" aria-hidden="true" />
      <button role="tab" aria-selected={stage === 'yourgifts'} data-tour="your-gifts"
        className={`stage stage-side${stage === 'yourgifts' ? ' active' : ''}`} onClick={() => onOpen('yourgifts')}>
        <span className="stage-n" aria-hidden="true">★</span>
        <span className="stage-text"><b>Gifts for your team</b><small>Ranked for your run</small></span>
      </button>
    </nav>
  )
}
