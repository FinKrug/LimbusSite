/**
 * E.G.O gift fusion, as the game does it (wiki: Mirror Dungeon > Gift Fusion Details).
 *
 * - Pick a keyword category, then 2-3 gifts (up to 5 in a Super Shop).
 * - Recipe fusions: an exact set of gifts gives a fixed gift that can't be had
 *   any other way. Lunar Memory needs 5 (Super Shop only).
 * - Random fusions: any other set gives a random non-recipe gift. Its tier comes
 *   from fusion points (I 3, II 6, III 10, IV 15, V 30); it's of the chosen keyword
 *   with 60% (2 gifts), 90% (3) or 99% (4+) chance, and the pool includes gifts
 *   exclusive to the current floor's theme pack.
 *
 * Last chances: a current-pack exclusive you don't have, that no pack later in the run
 * can give (`lastChanceGifts`), counts x(1 + lastChance) in a fusion's expected value,
 * and suggestions aim for it: for each one that fits your team, the spare gifts that make
 * its keyword and tier with the best odds of rolling it come first ("Last chance at X").
 * Main-pool gifts can still be bought later; these can't.
 */
import { fullTierValue, intrinsicScore, isGone, setHas, setKeepValue, isHiddenPack, packOnFloor, packPool, recipeGiveUp, scoreGift, type GiftScore, type RunContext } from './scoring'
import { isVestige } from './vestiges'
import { fusableThisRun, mustHave, mustHaveRecipes, neededPiece, recipeProgress, type RecipeProgress } from './musthave'
import type { Combo, Fusion, Gift, ThemePack } from './types'

/** Keyword categories on the fusion screen. */
import { FUSION_KEYWORDS } from './types'
export { FUSION_KEYWORDS }
export type FusionKeyword = (typeof FUSION_KEYWORDS)[number]

export const FUSION_POINTS: Record<number, number> = { 1: 3, 2: 6, 3: 10, 4: 15, 5: 30, 6: 30 }

/** Can it go into a fusion? Not EX gifts (Finley, 2026-11-15: "you cannot fuse wealth"). */
export function canFuse(g: Gift): boolean {
  return (g.tier ?? 0) < 6
}
export const REGULAR_SLOTS = 3
export const SUPER_SLOTS = 5

export function fusionPoints(gifts: Gift[]): number {
  return gifts.reduce((sum, g) => sum + (FUSION_POINTS[g.tier ?? 1] ?? 3), 0)
}

/** Result tier from fusion points; Super Shops have slightly lower thresholds. */
export function fusionTier(points: number, superShop = false): number {
  const [i, ii, iii] = superShop ? [9, 14, 21] : [10, 16, 24]
  return points <= i ? 1 : points <= ii ? 2 : points <= iii ? 3 : 4
}

/** Chance the result has the chosen keyword. */
export function keywordChance(count: number): number {
  return count >= 4 ? 0.99 : count === 3 ? 0.9 : count === 2 ? 0.6 : 0
}

/**
 * How many gifts random fusions should use (Finley, 2026-11-23): 'safe' prefers 4+ gifts at a Super
 * Shop for the 99% keyword chance; 'keep' never suggests more than 3 (90%), so you keep more gifts.
 * Regular shops fuse at most 3 gifts, so it only changes Super Shop suggestions.
 */
export type FuseOdds = 'safe' | 'keep'

/** Gift counts the setting allows. */
export function oddsAllow(count: number, odds: FuseOdds): boolean {
  return odds === 'keep' ? count <= 3 : true
}
/** 1 when the setting prefers this many gifts (4+ at a Super Shop on 'safe'), else 0: compared before value. */
export function oddsPrefer(count: number, odds: FuseOdds, superShop: boolean): number {
  return odds === 'safe' && superShop && count >= 4 ? 1 : 0
}

/** Points still needed to reach a tier (0 if already there). */
export function pointsFor(tier: number, superShop = false): number {
  const lows = superShop ? { 1: 0, 2: 10, 3: 15, 4: 22 } : { 1: 0, 2: 11, 3: 17, 4: 25 }
  return lows[tier as 1 | 2 | 3 | 4] ?? 0
}

/**
 * Super Shop shortcut (Finley, 2026-11-20: "when fusing for gifts like Ruin you can skip the fusion
 * for Eerie Effigy assuming it is a super shop and you have all the ingredients"): an ingredient that
 * is itself a recipe's result can be left out and its own ingredients put in instead, when it all
 * fits in a Super Shop's 5 slots. Ruin = Broken Revolver + Thunderbranch + Eerie Effigy, so at a
 * Super Shop Broken Revolver + Thunderbranch + Bone Stake + Shard of Apocalypse make Ruin directly.
 * Returns each such way of making `f`, with the intermediate recipes it skips.
 */
export function superShortcuts(f: Fusion, fusions: Fusion[]): { ingredients: string[]; skipped: string[] }[] {
  if (f.any_of) return []
  const byResult = new Map(fusions.filter((x) => !x.any_of).map((x) => [x.result, x]))
  let ways: { ingredients: string[]; skipped: string[] }[] = [{ ingredients: [], skipped: [] }]
  for (const id of f.ingredients) {
    const sub = byResult.get(id)
    ways = ways.flatMap((w) => [
      { ingredients: [...w.ingredients, id], skipped: w.skipped },
      ...(sub ? [{ ingredients: [...w.ingredients, ...sub.ingredients], skipped: [...w.skipped, id] }] : []),
    ])
  }
  return ways.filter((w) => w.skipped.length > 0 && w.ingredients.length <= SUPER_SLOTS)
}

/** Does this set of gifts (with repeats) make a recipe? At a Super Shop, also through a shortcut. */
export function matchRecipe(ids: string[], fusions: Fusion[], superShop = false): Fusion | null {
  const sorted = [...ids].sort()
  const same = (a: string[]) => a.length === sorted.length && [...a].sort().every((x, k) => x === sorted[k])
  if (superShop) {
    for (const f of fusions) if (superShortcuts(f, fusions).some((w) => same(w.ingredients))) return f
  }
  for (const f of fusions) {
    const extra = f.any_of?.count ?? 0
    if (f.ingredients.length + extra !== ids.length) continue
    const rest = [...sorted]
    let ok = true
    for (const i of f.ingredients) {
      const k = rest.indexOf(i)
      if (k < 0) { ok = false; break }
      rest.splice(k, 1)
    }
    if (ok && (!f.any_of ? rest.length === 0 : rest.every((r) => f.any_of!.from.includes(r)))) return f
  }
  return null
}

/** Gifts a random fusion can give: standard gifts of that keyword and tier, plus the
 *  current pack's exclusives. Never recipe results, vestiges, gifts you own, or reward-only
 *  gifts (Burning Fate only comes from clearing Bearers of Weight). */
export function randomPool(ctx: RunContext, keyword: string, tier: number, pack: ThemePack | null): Gift[] {
  const recipeResults = new Set(ctx.data.fusions.map((f) => f.result))
  return ctx.data.gifts.filter((g) =>
    g.keyword === keyword && g.tier === tier && !ctx.owned.has(g.id) && !isGone(ctx, g.id) && !recipeResults.has(g.id) && !isVestige(g.id)
    && !g.reward_only
    && (g.pools.includes('main') || (pack !== null && pack.gifts.includes(g.id))))
}

export const FUSION_WEIGHTS = {
  /** A last-chance pack exclusive counts x(1 + this) in a fusion's expected value. */
  lastChance: 0.6,
}

/**
 * The current pack's exclusives you can't get later this run: you don't have them, they
 * aren't in the main pool, and no pack you haven't played that shows up on a later floor
 * has them. Fusing here is one more way to roll them before they're gone.
 */
export function lastChanceGifts(ctx: RunContext, pack: ThemePack | null): Set<string> {
  if (!pack) return new Set()
  const floor = ctx.run.floor ?? 1
  const visited = new Set(Object.values(ctx.run.visited ?? {}))
  const laterPacks = ctx.data.themePacks.filter((p) => {
    // A hidden pack (The B.E.) is no second chance: it almost never shows up.
    if (p.id === pack.id || visited.has(p.id) || isHiddenPack(p)) return false
    for (let f = floor + 1; f <= ctx.run.floors; f++) if (packOnFloor(p, ctx.run.difficulty, f)) return true
    return false
  })
  return new Set(pack.gifts.filter((id) => {
    const g = ctx.giftsById.get(id)
    if (!g || ctx.owned.has(id) || isGone(ctx, id) || g.pools.includes('main')) return false
    return !laterPacks.some((p) => packPool(p).includes(id))
  }))
}

export interface PoolForecast {
  tier: number
  chance: number
  pool: GiftScore[]
  /** Average score of the pool for your team (last chances count extra). */
  expected: number
  /** Gifts in the pool only because of the current theme pack. */
  fromPack: GiftScore[]
  /** Pack exclusives in the pool that fit your team (fit 0.35+, or built for it) and won't show up again this run. */
  lastChance: GiftScore[]
  /** Chance the fusion gives one of `lastChance`. */
  lastChanceOdds: number
  /** What this fusion is for: results that do something real for your team (fit 0.35+, or built for it), best first. */
  targets: GiftScore[]
  /** Chance the fusion gives one of `targets`. */
  targetOdds: number
}

/** "Bleed set" / "combo with Downpour" when a gift counts as a set or combo piece, else null. */
export function setOrComboOf(g: GiftScore): string | null {
  const set = g.parts.find((p) => p.kind === 'set')
  if (set) return set.label.replace(/^Piece of the /, '')
  const combo = g.parts.find((p) => p.kind === 'combo')
  return combo ? combo.label.replace(/^Combos with /, 'combo with ') : null
}

/** Attack types count as a fusion keyword when at least this share of your deployed units use them. */
export const FUSION_ATTACK_SHARE = 0.4

/**
 * Keywords worth fusing toward: the status keywords your team uses, plus an attack type most of
 * your team uses. One Blunt unit (Ishmael on Heishou) doesn't make Blunt gifts worth fusing for.
 */
export function fusionKeywords(ctx: RunContext, teamKeywords: string[]): string[] {
  const p = ctx.profile
  const attacks = [...p.attackCounts].filter(([, n]) => p.attackKnown && n / p.attackKnown >= FUSION_ATTACK_SHARE).map(([t]) => t)
  // Combos: the keyword-free sets work for any team, and a hand-picked combo you've started is
  // worth finishing, so the keywords of their missing pieces are worth fusing toward too.
  const comboKeywords: string[] = []
  for (const c of ctx.combos) {
    const missing = c.gifts.filter((id) => !setHas(ctx, id) && !isGone(ctx, id))
    if (!missing.length || (!c.any_team && missing.length === c.gifts.length)) continue
    for (const id of missing) {
      const k = ctx.giftsById.get(id)?.keyword
      if (k) comboKeywords.push(k)
    }
  }
  // Pieces of a must-have you've started (Lunar Memory's Memories and Sin Fragments): any keyword.
  for (const m of mustHavePieces(ctx)) {
    if (!m.progress.have) continue
    for (const g of m.pieces) if (g.keyword) comboKeywords.push(g.keyword)
  }
  return [...new Set([...teamKeywords, ...attacks, ...comboKeywords])].filter((k) => (FUSION_KEYWORDS as readonly string[]).includes(k))
}

/** Scored random pools by keyword and tier (they don't depend on the ingredients). */
export type PoolCache = Map<string, GiftScore[]>

export function forecast(
  ctx: RunContext, keyword: string, gifts: Gift[], pack: ThemePack | null, superShop: boolean,
  last: Set<string> = lastChanceGifts(ctx, pack), cache?: PoolCache,
): PoolForecast {
  const tier = fusionTier(fusionPoints(gifts), superShop)
  const key = `${keyword}|${tier}`
  let pool = cache?.get(key)
  if (!pool) {
    pool = randomPool(ctx, keyword, tier, pack)
      .map((g) => ({ ...scoreGift(g, ctx), rating: 0 }))
      .sort((a, b) => b.score - a.score)
    cache?.set(key, pool)
  }
  // Only chase gifts that do something real for your team: ones that fit it, or pieces of a combo
  // (a keyword-free set works for any team, so its Bleed pieces are worth it on a Rupture team).
  // A needed piece of a must-have (Lunar Memory) counts too, whatever its keyword.
  const fits = (g: GiftScore) => g.fit >= KEEP_MIN_FIT || g.synergy || !!setOrComboOf(g)
    || mustHaveRecipes(g.gift, ctx).some((f) => fusableThisRun(f, ctx) && neededPiece(f, g.gift, ctx.owned))
  const lastChance = pool.filter((g) => last.has(g.gift.id) && fits(g))
  const value = (g: GiftScore) => g.score * (lastChance.includes(g) ? 1 + FUSION_WEIGHTS.lastChance : 1)
  const expected = pool.length ? pool.reduce((s, g) => s + value(g), 0) / pool.length : 0
  const fromPack = pack ? pool.filter((g) => pack.gifts.includes(g.gift.id) && !g.gift.pools.includes('main')) : []
  const chance = keywordChance(gifts.length)
  const lastChanceOdds = pool.length ? chance * lastChance.length / pool.length : 0
  const targets = pool.filter(fits)
  const targetOdds = pool.length ? chance * targets.length / pool.length : 0
  return { tier, chance, pool, expected, fromPack, lastChance, lastChanceOdds, targets, targetOdds }
}

/** How much a gift you own is worth keeping (vestiges do nothing on their own): what it does for
 *  your team, plus being a piece of a keyword-free set (Smokes and Wires in the Bleed set). */
export function keepValue(g: Gift, ctx: RunContext): number {
  if (isVestige(g.id)) return 0
  return intrinsicScore(g, ctx).score + setKeepValue(g, ctx)
}

/** A lone piece of a keyword-free set is kept while at least this many floors are left (the one
 *  you're on counts). Later, with no time to collect the rest, it's judged on its own. */
export const LONE_SET_FLOORS = 4

/** Below this share of a fitting gift of its tier, a gift you own is worth selling or fusing. */
export const SPARE_SHARE = 0.35
/** Below this share it does next to nothing: fuse it now. */
export const FUSE_NOW_SHARE = 0.2

export interface KeepNote {
  gift: Gift
  value: number
  /** value / what a fitting gift of its tier is worth: Ebony Brooch on a Rupture team is ~1.4,
   *  Respite with no Bleed users 0. Judged per gift, not against your best gift. */
  share: number
  /** Why to keep it despite a low value, or null. */
  keepFor: string | null
}

/**
 * Is this recipe worth holding ingredients for? Only if its result does something for
 * your team: Desperado doesn't for a team with no Ammo users, so Staticky Two-way Radio
 * and Torn Bandolier are fodder there, not pieces to keep.
 */
export function recipeWorthKeeping(f: Fusion, ctx: RunContext): boolean {
  const result = ctx.giftsById.get(f.result)
  return !!result && intrinsicScore(result, ctx).fit >= KEEP_MIN_FIT
}
/** A recipe result must fit your team at least this well to hold its pieces. */
const KEEP_MIN_FIT = 0.35

/** Worth selling or fusing: a vestige, or a gift that does little for your team (not kept for a recipe or combo). */
export function isSpare(n: KeepNote): boolean {
  return !n.keepFor && (isVestige(n.gift.id) || n.share < SPARE_SHARE)
}

/** Owned gifts (one row per copy), cheapest to give up first, with what they're kept for. */
export function fodder(ctx: RunContext, owned: string[]): KeepNote[] {
  const recipeIngredient = (id: string) => ctx.data.fusions.find((f) =>
    !ctx.owned.has(f.result) && !isGone(ctx, f.result) && !mustHave(f.result) && [...f.ingredients, ...(f.any_of?.from ?? [])].includes(id)
    && f.ingredients.some((i) => i !== id && ctx.owned.has(i)) && recipeWorthKeeping(f, ctx))
  const comboWith = (id: string): Combo | undefined => ctx.combos.find((c) =>
    c.gifts.includes(id) && c.gifts.some((o) => o !== id && ctx.owned.has(o)))
  // A keyword-free set works for any team, and its pieces supply what the others need (the Bleed set
  // brings its own Bleed), so even your only piece is worth keeping while there are floors left to
  // collect the rest (Finley, 2026-12-19: "I will eventually do bleed and it works if the enemy has
  // bleed", about Smokes and Wires on a team with no Bleed users).
  const floorsLeft = ctx.run.floor === null ? ctx.run.floors : ctx.run.floors - ctx.run.floor + 1
  const openSet = (id: string): Combo | undefined => floorsLeft < LONE_SET_FLOORS ? undefined : ctx.combos.find((c) =>
    c.any_team && c.gifts.includes(id) && c.gifts.some((o) => o !== id && !setHas(ctx, o) && !isGone(ctx, o)))
  // Pieces of a must-have (Lunar Memory) are always kept on a run that can fuse it.
  const mustPiece = (g: Gift) => mustHaveRecipes(g, ctx).find((f) => fusableThisRun(f, ctx) && neededPiece(f, g, ctx.owned))
  const valued = (g: Gift) => {
    const value = keepValue(g, ctx)
    return { gift: g, value, share: isVestige(g.id) ? 0 : value / fullTierValue(g) }
  }
  return owned
    .map((id) => ctx.giftsById.get(id))
    .filter((g): g is Gift => !!g && canFuse(g))
    .map((g) => {
      const m = mustPiece(g)
      if (m) {
        const name = ctx.giftsById.get(m.result)?.name ?? m.result
        return { ...valued(g), keepFor: `piece of ${name}: always build toward it (${mustHave(m.result)!.short})` }
      }
      const r = isVestige(g.id) ? undefined : recipeIngredient(g.id)
      const c = isVestige(g.id) ? undefined : comboWith(g.id)
      const set = isVestige(g.id) || c ? undefined : openSet(g.id)
      const keepFor = r ? `ingredient for ${ctx.giftsById.get(r.result)?.name ?? r.result}`
        : c ? `combo with ${c.gifts.filter((o) => o !== g.id && ctx.owned.has(o)).map((o) => ctx.giftsById.get(o)?.name).join(', ')}`
          : set ? `piece of the ${set.name} (works for any team): keep it while there are floors left to collect the rest`
            : null
      return { ...valued(g), keepFor }
    })
    .sort((a, b) => Number(!!a.keepFor) - Number(!!b.keepFor) || a.value - b.value)
}

export interface FusionIdea {
  keyword: string
  /** Other keywords the same gifts would fuse into about as well. */
  alsoKeywords: string[]
  /** What each other keyword would be for (its `targets`). */
  alsoTargets: Record<string, GiftScore[]>
  ingredients: KeepNote[]
  forecast: PoolForecast
  /** Value given up (sum of the ingredients' keep values). */
  cost: number
  /** chance x expected - cost. */
  gain: number
  superShop: boolean
  /** Aimed at a pack exclusive you won't get another chance at this run. */
  chase: GiftScore | null
  /** Also (or only) aimed at a missing piece of a gift set or must-have (Lunar Memory). */
  forSet?: SetAim
}

/** The set or must-have pieces a suggested fusion can give. */
export interface SetAim {
  name: string
  anyTeam: boolean
  pieces: Gift[]
  /** Chance of getting one of `pieces` with this fusion's gifts. */
  odds: number
  poolSize: number
  mustHave?: { have: number; total: number }
}

/** The best random fusion for each keyword your team uses, from the gifts you'd miss least. */
export function fusionIdeas(
  ctx: RunContext, owned: string[], keywords: string[], pack: ThemePack | null, superShop: boolean, odds: FuseOdds = 'safe',
): FusionIdea[] {
  // Gifts you'd miss least; gifts kept for a recipe or combo are never suggested.
  const pool = fodder(ctx, owned).filter((f) => !f.keepFor).slice(0, superShop ? 14 : 24)
  const max = superShop ? SUPER_SLOTS : REGULAR_SLOTS
  const last = lastChanceGifts(ctx, pack)
  const cache: PoolCache = new Map()
  // Every set of 2..max spare gifts (as many as the odds setting allows), once.
  const combos: KeepNote[][] = []
  const walk = (start: number, combo: KeepNote[]) => {
    if (combo.length >= 2 && oddsAllow(combo.length, odds)) combos.push(combo)
    if (combo.length === max) return
    for (let k = start; k < pool.length; k++) walk(k + 1, [...combo, pool[k]])
  }
  walk(0, [])
  const idea = (keyword: string, combo: KeepNote[], chase: GiftScore | null = null): FusionIdea | null => {
    const f = forecast(ctx, keyword, combo.map((c) => c.gift), pack, superShop, last, cache)
    // Nothing in the pool would do anything for your team: not worth fusing for.
    if (!f.pool.length || !f.targets.length) return null
    const cost = combo.reduce((s, c) => s + c.value, 0)
    return { keyword, alsoKeywords: [], alsoTargets: {}, ingredients: combo, forecast: f, cost, gain: f.chance * f.expected - cost, superShop, chase }
  }

  // Last chances first: for each pack exclusive that fits your team and won't come back this
  // run, the spare gifts that roll it most often (then give up the least).
  const chased: FusionIdea[] = []
  const targets = [...last].map((id) => ctx.giftsById.get(id)!)
    .filter((g) => g.keyword && (FUSION_KEYWORDS as readonly string[]).includes(g.keyword))
  for (const g of targets) {
    let best: FusionIdea | null = null
    for (const combo of combos) {
      if (fusionTier(fusionPoints(combo.map((c) => c.gift)), superShop) !== g.tier) continue
      const i = idea(g.keyword!, combo)
      const target = i?.forecast.lastChance.find((x) => x.gift.id === g.id)
      if (!i || !target || i.gain <= 0) continue
      i.chase = target
      const hit = i.forecast.lastChanceOdds
      const pref = oddsPrefer(combo.length, odds, superShop) - (best ? oddsPrefer(best.ingredients.length, odds, superShop) : 0)
      if (!best || pref > 0 || (pref === 0 && (hit > best.forecast.lastChanceOdds + 1e-9
        || (Math.abs(hit - best.forecast.lastChanceOdds) < 1e-9 && i.cost < best.cost)))) best = i
    }
    if (best) chased.push(best)
  }

  const ideas: FusionIdea[] = []
  for (const keyword of keywords) {
    let best: FusionIdea | null = null
    for (const combo of combos) {
      const i = idea(keyword, combo)
      if (!i || i.gain <= 0) continue
      const pref = best ? oddsPrefer(combo.length, odds, superShop) - oddsPrefer(best.ingredients.length, odds, superShop) : 1
      if (pref > 0 || (pref === 0 && i.gain > best!.gain)) best = i
    }
    if (best && best.gain > 0) ideas.push(best)
  }
  // The same gifts suggested for several keywords: one idea, with the others as alternatives.
  const out: FusionIdea[] = []
  const sameSet = (a: FusionIdea, b: FusionIdea) =>
    a.ingredients.map((i) => i.gift.id).join() === b.ingredients.map((i) => i.gift.id).join()
  for (const i of chased.sort((a, b) => b.chase!.score - a.chase!.score)) {
    if (!out.some((o) => sameSet(o, i))) out.push(i)
  }
  for (const i of ideas.sort((a, b) => b.gain - a.gain)) {
    const same = out.find((o) => sameSet(o, i))
    if (same) {
      if (same.keyword !== i.keyword) {
        same.alsoKeywords.push(i.keyword)
        same.alsoTargets[i.keyword] = i.forecast.targets
      }
    } else out.push(i)
  }
  return out
}

export interface RecipePlan {
  fusion: Fusion
  result: Gift
  have: Gift[]
  missing: Gift[]
  /** For "any N of" recipes: how many of those you still need. */
  anyMissing: number
  ready: boolean
  resultScore: number
  giveUp: number
  worthIt: boolean
  /** Ingredients the result does the job of (same keyword): fusing loses little. */
  covered: Gift[]
  /** The gifts that go in (the recipe's, or a Super Shop shortcut's). */
  uses: string[]
  /** Intermediate recipes a Super Shop shortcut skips (superShortcuts): made ready this way. */
  skipped: Gift[]
  /** Not at a Super Shop, but one could make it now by skipping these (you have every ingredient). */
  atSuperShop: Gift[]
}

/** Recipes you've started (or whose result is great for you), closest first. */
export function recipePlans(ctx: RunContext, owned: string[], opts: { superShop?: boolean } = {}): RecipePlan[] {
  const counts = new Map<string, number>()
  for (const id of owned) counts.set(id, (counts.get(id) ?? 0) + 1)
  const plans: RecipePlan[] = []
  for (const f of ctx.data.fusions) {
    const result = ctx.giftsById.get(f.result)
    if (!result || ctx.owned.has(f.result) || isGone(ctx, f.result)) continue
    const fixed = f.ingredients.map((i) => ctx.giftsById.get(i)).filter((g): g is Gift => !!g)
    const have = fixed.filter((g) => counts.has(g.id))
    const missing = fixed.filter((g) => !counts.has(g.id))
    const anyHave = f.any_of ? f.any_of.from.filter((i) => counts.has(i)).length : 0
    const anyMissing = f.any_of ? Math.max(0, f.any_of.count - anyHave) : 0
    const started = have.length + anyHave > 0
    const resultScore = intrinsicScore(result, ctx).score
    // Must-haves (Lunar Memory) are always listed on a run that can fuse them, started or not.
    if (!started && !(mustHave(f.result) && fusableThisRun(f, ctx))) continue
    // Ingredients the result covers (same keyword) count little: it does their job, better.
    const anyGifts = f.any_of ? f.any_of.from.filter((i) => counts.has(i)).map((i) => ctx.giftsById.get(i)).filter((g): g is Gift => !!g) : []
    const ready = missing.length === 0 && anyMissing === 0
    const anyUses = f.any_of ? f.any_of.from.filter((i) => counts.has(i)).slice(0, f.any_of.count) : []
    // A Super Shop shortcut you have every gift for (and the intermediate you'd otherwise make first).
    const shortcut = ready ? undefined : superShortcuts(f, ctx.data.fusions).find((w) => {
      const need = new Map<string, number>()
      for (const id of w.ingredients) need.set(id, (need.get(id) ?? 0) + 1)
      return [...need].every(([id, n]) => (counts.get(id) ?? 0) >= n)
    })
    if (shortcut && opts.superShop) {
      const uses = shortcut.ingredients.map((i) => ctx.giftsById.get(i)).filter((g): g is Gift => !!g)
      const sc = recipeGiveUp(result, uses, ctx)
      plans.push({
        fusion: f, result, have: uses, missing: [], anyMissing: 0, ready: true,
        resultScore, giveUp: sc.value, worthIt: resultScore >= sc.value * 0.8, covered: sc.covered,
        uses: shortcut.ingredients, skipped: shortcut.skipped.map((i) => ctx.giftsById.get(i)).filter((g): g is Gift => !!g), atSuperShop: [],
      })
      continue
    }
    const { value: giveUp, covered } = recipeGiveUp(result, [...have, ...anyGifts], ctx)
    plans.push({
      fusion: f, result, have, missing, anyMissing, ready,
      resultScore, giveUp, worthIt: resultScore >= giveUp * 0.8, covered,
      uses: [...f.ingredients, ...anyUses], skipped: [],
      atSuperShop: shortcut ? shortcut.skipped.map((i) => ctx.giftsById.get(i)).filter((g): g is Gift => !!g) : [],
    })
  }
  return plans.sort((a, b) =>
    Number(b.ready) - Number(a.ready)
    || Number(!!mustHave(b.result.id)) - Number(!!mustHave(a.result.id))
    || (a.missing.length + a.anyMissing) - (b.missing.length + b.anyMissing)
    || b.resultScore - a.resultScore)
}

/** How much more a must-have's piece counts than a set piece of the same odds (x(1 + pieces had / needed)). */
export const MUST_PIECE_WEIGHT = 2
/** A fused piece of a must-have is worth this share of the result x (pieces with it / pieces needed):
 *  the last piece of Lunar Memory is worth giving up a few gifts you use. */
export const MUST_PIECE_FUSE = 0.6

/** Must-have recipes (Lunar Memory) this run can fuse and you don't own, with the pieces you still need. */
export function mustHavePieces(ctx: RunContext): { fusion: Fusion; result: Gift; pieces: Gift[]; progress: RecipeProgress }[] {
  const out: { fusion: Fusion; result: Gift; pieces: Gift[]; progress: RecipeProgress }[] = []
  for (const f of ctx.data.fusions) {
    const result = ctx.giftsById.get(f.result)
    if (!result || !mustHave(f.result) || ctx.owned.has(f.result) || !fusableThisRun(f, ctx)) continue
    const progress = recipeProgress(f, ctx.owned)
    const ids = [...f.ingredients.filter((i) => !ctx.owned.has(i)),
      ...(progress.anyMissing > 0 ? (f.any_of?.from ?? []).filter((i) => !ctx.owned.has(i)) : [])]
    const pieces = ids.map((i) => ctx.giftsById.get(i)).filter((g): g is Gift => !!g)
    if (pieces.length) out.push({ fusion: f, result, pieces, progress })
  }
  return out
}

export interface ComboFusion {
  combo: Combo
  keyword: string
  tier: number
  /** The set's missing pieces this fusion can give. */
  pieces: Gift[]
  ingredients: KeepNote[]
  /** Chance of getting one of `pieces`. */
  odds: number
  poolSize: number
  superShop: boolean
  /** A piece of a must-have (Lunar Memory) rather than a set: pieces you have / need. */
  mustHave?: { have: number; total: number }
  /** What one of the must-have's pieces is worth to you (must-haves only). */
  worth?: number
}

/**
 * Fusions aimed at your gift sets and combos, made only from gifts that do little for you: for each
 * set with missing pieces a random fusion can give (keyword + tier), the spare gifts that hit that
 * tier with the best odds. The keyword-free sets work for any team, so a Rupture team still fuses
 * Bleed for the Bleed set.
 */
export function comboFusions(
  ctx: RunContext, owned: string[], pack: ThemePack | null, superShop: boolean, n = 4, odds: FuseOdds = 'safe',
): ComboFusion[] {
  const spare = fodder(ctx, owned).filter(isSpare).slice(0, superShop ? 14 : 24)
  const max = superShop ? SUPER_SLOTS : REGULAR_SLOTS
  const sets: KeepNote[][] = []
  const walk = (start: number, combo: KeepNote[]) => {
    if (combo.length >= 2 && oddsAllow(combo.length, odds)) sets.push(combo)
    if (combo.length === max) return
    for (let k = start; k < spare.length; k++) walk(k + 1, [...combo, spare[k]])
  }
  walk(0, [])
  const out: (ComboFusion & { rank: number })[] = []
  /** `worth`: what one of the pieces is worth; then the ingredients may be gifts you use, as long as
   *  odds x worth beats what you give up. Without it, only spare gifts, best odds first. */
  const aim = (c: Combo, missing: Gift[], weight: number, from = sets, worth?: number, mustHave?: ComboFusion['mustHave']) => {
    const groups = new Map<string, Gift[]>()
    for (const g of missing) {
      if (!g.keyword || !(FUSION_KEYWORDS as readonly string[]).includes(g.keyword) || !g.tier || g.tier > 4) continue
      const key = `${g.keyword}|${g.tier}`
      groups.set(key, [...(groups.get(key) ?? []), g])
    }
    for (const [key, group] of groups) {
      const [keyword, t] = key.split('|')
      const tier = Number(t)
      const pool = randomPool(ctx, keyword, tier, pack)
      const pieces = group.filter((g) => pool.some((p) => p.id === g.id))
      if (!pieces.length) continue
      let best: { ingredients: KeepNote[]; odds: number; cost: number } | null = null
      const better = (ing: KeepNote[], hit: number, cost: number) => {
        if (!best) return true
        const pref = oddsPrefer(ing.length, odds, superShop) - oddsPrefer(best.ingredients.length, odds, superShop)
        if (pref) return pref > 0
        return worth !== undefined ? hit * worth - cost > best.odds * worth - best.cost + 1e-9
          : hit > best.odds + 1e-9 || (Math.abs(hit - best.odds) < 1e-9 && cost < best.cost)
      }
      for (const ing of from) {
        if (fusionTier(fusionPoints(ing.map((x) => x.gift)), superShop) !== tier) continue
        const hit = keywordChance(ing.length) * pieces.length / pool.length
        const cost = ing.reduce((s, x) => s + x.value, 0)
        if (worth !== undefined && hit * worth <= cost) continue
        if (better(ing, hit, cost)) best = { ingredients: ing, odds: hit, cost }
      }
      if (!best || (worth !== undefined && best.odds * worth <= best.cost)) continue
      out.push({ combo: c, keyword, tier, pieces, ingredients: best.ingredients, odds: best.odds, poolSize: pool.length, superShop,
        rank: weight * best.odds, ...(mustHave ? { mustHave, worth } : {}) })
    }
  }
  for (const c of ctx.combos) {
    const missing = c.gifts.filter((id) => !setHas(ctx, id) && !isGone(ctx, id))
      .map((id) => ctx.giftsById.get(id)).filter((g): g is Gift => !!g)
    // A hand-picked combo only once you have a piece; the keyword-free sets always.
    if (!missing.length || (!c.any_team && missing.length === c.gifts.length)) continue
    aim(c, missing, c.any_team ? 1 - 0.1 * ((c.rank ?? 1) - 1) : 1.2)
  }
  // Must-haves you've started (Lunar Memory): a missing piece beats a set piece, more the closer
  // you are (Finley, 2026-10-27: one away from Lunar Memory is worth more than a Rupture set piece).
  // Its piece is worth giving up gifts you use, not just spare ones.
  const started = mustHavePieces(ctx).filter((m) => m.progress.have > 0)
  if (started.length) {
    const usable = fodder(ctx, owned).filter((f) => !f.keepFor).slice(0, superShop ? 14 : 24)
    const usableSets: KeepNote[][] = []
    const walkU = (start: number, combo: KeepNote[]) => {
      if (combo.length >= 2 && oddsAllow(combo.length, odds)) usableSets.push(combo)
      if (combo.length === max) return
      for (let k = start; k < usable.length; k++) walkU(k + 1, [...combo, usable[k]])
    }
    walkU(0, [])
    for (const m of started) {
      const share = m.progress.have / m.progress.total
      const worth = intrinsicScore(m.result, ctx).score * MUST_PIECE_FUSE * (m.progress.have + 1) / m.progress.total
      const before = out.length
      aim({ id: `must-${m.result.id}`, name: m.result.name, gifts: m.pieces.map((g) => g.id), why: mustHave(m.result.id)!.why },
        m.pieces, MUST_PIECE_WEIGHT * (1 + share), usableSets, worth, { have: m.progress.have, total: m.progress.total })
      // "Any 2 Sin Fragments": every keyword works, so only show the best one.
      const mine = out.splice(before)
      const net = (x: ComboFusion) => x.odds * worth - x.ingredients.reduce((t, i) => t + i.value, 0)
      if (mine.length) out.push(mine.reduce((a, b) => (net(b) > net(a) + 1e-9 ? b : a)))
    }
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, n).map(({ rank: _r, ...x }) => x)
}

/**
 * The one list of suggested fusions (Finley, 2026-11-23: no separate list for Lunar Memory and gift
 * sets). Random fusions for your keywords (`fusionIdeas`) and fusions aimed at set or must-have
 * pieces (`comboFusions`) are ranked together by what they're worth to your team: a set piece's
 * value is already in its score, and a must-have piece counts its share of the result. A fusion
 * aimed at a set with the same keyword and tier as another idea is folded into it.
 */
export function suggestedFusions(
  ctx: RunContext, owned: string[], keywords: string[], pack: ThemePack | null, superShop: boolean,
  opts: { n?: number; odds?: FuseOdds } = {},
): FusionIdea[] {
  const { n = 6, odds = 'safe' } = opts
  const ideas = fusionIdeas(ctx, owned, keywords, pack, superShop, odds)
  const last = lastChanceGifts(ctx, pack)
  const aimFor = (c: ComboFusion, f: PoolForecast): SetAim => ({
    name: c.combo.name, anyTeam: !!c.combo.any_team, pieces: c.pieces,
    odds: f.pool.length ? f.chance * c.pieces.length / f.pool.length : 0, poolSize: f.pool.length,
    ...(c.mustHave ? { mustHave: c.mustHave } : {}),
  })
  for (const c of comboFusions(ctx, owned, pack, superShop, 8, odds)) {
    const same = ideas.find((i) => i.keyword === c.keyword && i.forecast.tier === c.tier)
    if (same) {
      const aim = aimFor(c, same.forecast)
      if (!same.forSet) same.forSet = aim
      if (c.worth !== undefined) same.gain = Math.max(same.gain, aim.odds * c.worth - same.cost)
      continue
    }
    const f = forecast(ctx, c.keyword, c.ingredients.map((i) => i.gift), pack, superShop, last)
    if (!f.pool.length) continue
    const cost = c.ingredients.reduce((s, i) => s + i.value, 0)
    const aim = aimFor(c, f)
    const gain = Math.max(f.chance * f.expected - cost, c.worth !== undefined ? aim.odds * c.worth - cost : -Infinity)
    if (gain <= 0) continue
    ideas.push({ keyword: c.keyword, alsoKeywords: [], alsoTargets: {}, ingredients: c.ingredients, forecast: f, cost, gain, superShop, chase: null, forSet: aim })
  }
  // Last chances first (as fusionIdeas has them), then must-have pieces (Finley, 2026-10-27: one away
  // from Lunar Memory beats a set piece), then by worth.
  const must = (i: FusionIdea) => Number(!!i.forSet?.mustHave)
  return ideas.sort((a, b) => Number(!!b.chase) - Number(!!a.chase)
    || (a.chase || b.chase ? 0 : must(b) - must(a) || b.gain - a.gain)).slice(0, n)
}
