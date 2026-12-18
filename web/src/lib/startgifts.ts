/**
 * E.G.O Gift Search: after the starting gifts, before the run, you can get up to 3 E.G.O gifts of
 * your choice for Starlight (START_RULES: Tier I–III, 70 / 160 / 270 Starlight; any gift the
 * Mirror Dungeon has, pack exclusives included, but not recipe results). Which ones, in order?
 *
 * A gift is worth buying up front when:
 *  - it lets you skip a theme pack: it's exclusive to a pack and is most of what that
 *    pack offers your team, so with it in hand you never need to enter that pack;
 *  - it's strong for your team and hard to find: exclusive to one or a few packs (that
 *    may not even show up), rather than a main-pool gift any shop or reward can give;
 *  - plus how good it is for your team on its own (Best gifts' score).
 *
 *   value = score x 0.5 + score x findFactor + skip
 *   findFactor = (0.25 for main-pool gifts, else min(1, 3 / packs in this difficulty that have it)) x ease, at most 2
 *   ease       = by the gift's keyword (Finley, 2026-12-18: "general gifts without a keyword are
 *                exponentially harder to get, and even if you enter a theme pack you're more likely
 *                to get the gift with the keyword than without"): random gifts lean toward the run's
 *                keyword and theme packs toward their keyword gifts, so a General gift (no keyword)
 *                is x2, one of your keywords (the starting keyword, or one 40%+ of the team uses) x0.5,
 *                any other keyword x1
 *   skip       = 0.8 x score x (its share of the pack's exclusives that fit your team), when that share >= 0.6
 *                and nothing else there is worth much to your team (40%+ of this one: any gift you'd
 *                still go in for, buyable or not); with one other that is and that you can buy too
 *                (Flower in the Mirror and Moon in the Water), the two are a pair: half that, counted
 *                on the pair's share, and the advice says to buy both. A pack with more than that for
 *                you (Nocturnal Sweeping: Strange Glyph Inscriptions, Talisman, Shadow Bamboo Hat,
 *                Harestride) is never one to skip.
 *
 * Picks are greedy: after each pick the rest are scored again as if you owned it, so a
 * second gift that applies the same status, or a gift that combos with the first, moves.
 */
import { isGone, isHiddenPack, makeContext, packInDifficulty, scoreGift, teamFocus, type GiftScore, type RunContext } from './scoring'
import type { Gift, ThemePack } from './types'

/** The pre-run purchase as the game offers it. Change these if the game does. */
export const START_RULES = { count: 3, maxTier: 3 }

export const START_WEIGHTS = {
  base: 0.5,
  mainFind: 0.25,
  rareAt: 3,
  skip: 0.8,
  skipShare: 0.6,
  /** Another exclusive of the pack worth this share of this gift makes them a pair to buy together. */
  pairMin: 0.6,
  /** Anything else in the pack worth this share of this gift means you'd still go in: no skip. */
  leftMin: 0.4,
  /** A pair's skip value, per gift (you need both to skip the pack). */
  pairSkip: 0.5,
  /** How much harder to find, by keyword: none (General), one of yours, any other. */
  ease: { general: 2, own: 0.5, other: 1 },
  /** A keyword this share of the team uses counts as yours. */
  ownShare: 0.4,
  /** The most findFactor can be (a General gift only one pack has: 1 x 2). */
  findMax: 2,
}

/** Your keywords: the run's starting keyword and the ones much of the team uses. */
export function ownKeywords(ctx: RunContext, keyword?: string | null): Set<string> {
  const out = new Set(teamFocus(ctx.profile).filter((k) => k.share >= START_WEIGHTS.ownShare).map((k) => k.keyword as string))
  if (keyword) out.add(keyword)
  return out
}

/** How the gift's keyword changes how hard it is to come by in the run. */
function keywordEase(g: Gift, own: Set<string>): { kind: 'general' | 'own' | 'other'; x: number } {
  const k = g.keyword && g.keyword !== 'None' ? g.keyword : null
  const kind = !k ? 'general' : own.has(k) ? 'own' : 'other'
  return { kind, x: START_WEIGHTS.ease[kind] }
}

export interface StartPick {
  score: GiftScore
  value: number
  /** Packs this gift lets you skip (with its partner, if it has one). */
  skips: ThemePack[]
  /** Another gift to buy with it: together they're what a pack has for your team. */
  partner?: Gift
  /** Short reasons, best first. */
  why: string[]
}

function candidates(ctx: RunContext): Gift[] {
  const recipe = new Set(ctx.data.fusions.map((f) => f.result))
  return ctx.data.gifts.filter((g) => (g.tier ?? 0) >= 1 && (g.tier ?? 0) <= START_RULES.maxTier && !g.fusion_recipe
    && !recipe.has(g.id) && !g.reward_only && !g.pools.includes('cursed') && !g.pools.includes('extreme') && !ctx.owned.has(g.id) && !isGone(ctx, g.id))
}

function judge(g: Gift, ctx: RunContext, packsForGift: Map<string, ThemePack[]>, buyable: Set<string>, own: Set<string>): StartPick | null {
  const s = { ...scoreGift(g, ctx), rating: 0 }
  if (!(s.fit > 0 || s.synergy) || s.score <= 0) return null
  const W = START_WEIGHTS
  // Hidden packs (The B.E.) are too rare to count as a place to find it.
  const packs = (packsForGift.get(g.id) ?? []).filter((p) => packInDifficulty(p, ctx.run.difficulty) && !isHiddenPack(p))
  const main = g.pools.includes('main')
  const ease = keywordEase(g, own)
  const find = Math.min(W.findMax, (main ? W.mainFind : packs.length ? Math.min(1, W.rareAt / packs.length) : 0) * ease.x)
  const why: string[] = []
  // Packs whose value for your team is mostly this gift.
  const skips: ThemePack[] = []
  let skip = 0
  let partner: { gift: Gift; pack: ThemePack } | undefined
  // A pack it's exclusive to that still has more for your team.
  let stays: { pack: ThemePack; names: string[] } | undefined
  for (const p of packs.filter((x) => x.gifts.includes(g.id))) {
    const fitting = p.gifts.filter((id) => !ctx.owned.has(id)).map((id) => ctx.giftsById.get(id))
      .filter((x): x is Gift => !!x).map((x) => (x.id === g.id ? s : scoreGift(x, ctx)))
      .filter((x) => x.fit > 0 || x.synergy)
    const total = fitting.reduce((a, x) => a + x.score, 0)
    const others = fitting.filter((x) => x.gift.id !== g.id).sort((a, b) => b.score - a.score)
    // Gifts there you'd still enter the pack for.
    const worth = others.filter((x) => x.score >= W.leftMin * s.score)
    // The best other exclusive there you could buy too, if it's worth much to your team.
    const mate = others.find((x) => buyable.has(x.gift.id) && x.score >= W.pairMin * s.score)
    const share = total ? s.score / total : 0
    const pairShare = mate && total ? (s.score + mate.score) / total : 0
    if (!worth.length && share >= W.skipShare) {
      skips.push(p)
      skip = Math.max(skip, W.skip * s.score * share)
    } else if (mate && pairShare >= W.skipShare
      // Measured against the weaker of the two, so the advice holds whichever one you buy first.
      && !others.some((x) => x !== mate && x.score >= W.leftMin * Math.min(s.score, mate.score))) {
      skips.push(p)
      if (!partner) partner = { gift: mate.gift, pack: p }
      skip = Math.max(skip, W.skip * W.pairSkip * s.score * pairShare)
    } else if (worth.length && !stays) {
      stays = { pack: p, names: worth.slice(0, 3).map((x) => x.gift.name) }
    }
  }
  if (partner) {
    why.push(`Buy it with ${partner.gift.name}: the two are ${fittingPair(partner.pack, g, partner.gift)} ${partner.pack.name} has for your team, so with both you can skip it`)
  } else if (skips.length) {
    why.push(skips.length === 1
      ? `Lets you skip ${skips[0].name}: it's ${fittingWord(skips[0], g)} there for your team`
      : `Lets you skip ${skips.map((p) => p.name).slice(0, 2).join(' and ')}: it's what they offer your team`)
  } else if (stays) {
    why.push(`Doesn't let you skip ${stays.pack.name}: it also has ${listNames(stays.names)} for your team`)
  }
  if (!main && packs.length) {
    why.push(packs.length === 1 ? `Only in ${packs[0].name}, which may not show up: buying it guarantees it`
      : `Only in ${packs.length} theme packs: buying it guarantees it`)
  } else if (main) {
    why.push(ease.kind === 'general' ? 'Shops can also sell it, but a gift with no keyword rarely comes up any other way'
      : 'Shops and rewards can also give it, so it counts a bit less here')
  }
  if (ease.kind === 'general') why.push('No keyword: random gifts lean toward your keyword and theme packs toward theirs, so these are much harder to come by later')
  else if (ease.kind === 'own') why.push(`${g.keyword} is your keyword: the run keeps offering these, so it can wait`)
  const reason = s.reasons.find((r) => r.kind === 'good')
  if (reason) why.push(reason.text)
  return { score: s, value: s.score * W.base + s.score * find + skip, skips, partner: partner?.gift, why }
}

function listNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
}

function fittingPair(p: ThemePack, a: Gift, b: Gift): string {
  return p.gifts.length === 2 && p.gifts.includes(a.id) && p.gifts.includes(b.id) ? 'both gifts' : 'most of what'
}

function fittingWord(p: ThemePack, g: Gift): string {
  return p.gifts.length === 1 || p.gifts[0] === g.id ? 'the only gift' : 'most of what’s'
}

/** How many other options to list after the picks (the panel shows a few and can expand to all). */
export const START_OPTIONS = 30

/**
 * The best gifts to buy before the run, in order (count from START_RULES), plus other options:
 * the rest of the last round's ranking (scored as if you bought the picks before the last one).
 */
export function startingPicks(
  ctx: RunContext, packsForGift: Map<string, ThemePack[]>,
  /** The same context with other gifts owned (keeps your E.G.O, swaps, etc.). */
  rebuild: (owned: string[]) => RunContext = (owned) =>
    makeContext(ctx.data, ctx.lineup, owned, { deployed: ctx.deployed, tiers: ctx.tiers, run: ctx.run }),
  alternatives = START_OPTIONS,
  /** The run's starting keyword (random gifts lean toward it). */
  opts: { keyword?: string | null } = {},
): StartPlan {
  const own = ownKeywords(ctx, opts.keyword)
  const picks: StartPick[] = []
  let cur = ctx
  let alts: StartPick[] = []
  for (let k = 0; k < START_RULES.count; k++) {
    const pool = candidates(cur)
    const buyable = new Set(pool.map((g) => g.id))
    const ranked = pool.map((g) => judge(g, cur, packsForGift, buyable, own)).filter((x): x is StartPick => !!x)
      .sort((a, b) => b.value - a.value)
    if (!ranked.length) break
    picks.push(ranked[0])
    alts = ranked.slice(1, 1 + alternatives)
    if (k < START_RULES.count - 1) cur = rebuild([...cur.owned, ranked[0].score.gift.id])
  }
  return { picks, alternatives: alts, together: together(ctx, picks.map((p) => p.score.gift.id)) }
}

export interface StartPlan {
  picks: StartPick[]
  alternatives: StartPick[]
  /** What the picks do together: recipes they complete, packs they let you skip. */
  together: string[]
}

/** Recipes the picks complete (with what you own), and packs whose exclusives they all cover. */
function together(ctx: RunContext, ids: string[]): string[] {
  const have = new Set([...ctx.owned, ...ids])
  const out: string[] = []
  for (const f of ctx.data.fusions) {
    if (have.has(f.result) || f.any_of || !f.ingredients.some((i) => ids.includes(i))) continue
    if (f.ingredients.every((i) => have.has(i))) {
      out.push(`Together they fuse into ${ctx.giftsById.get(f.result)?.name ?? f.result}: fuse it at the first shop`)
    }
  }
  for (const p of ctx.data.themePacks) {
    if (!packInDifficulty(p, ctx.run.difficulty) || isHiddenPack(p)) continue
    const mine = p.gifts.filter((id) => ids.includes(id))
    if (mine.length < 2) continue
    const fitting = p.gifts.filter((id) => !ctx.owned.has(id)).filter((id) => {
      const g = ctx.giftsById.get(id)
      if (!g) return false
      const s = scoreGift(g, ctx)
      return s.fit > 0 || s.synergy
    })
    if (fitting.every((id) => ids.includes(id))) out.push(`Together they cover everything ${p.name} has for your team: you can skip it`)
  }
  // Sets (combos.json) the picks start: the other pieces you could buy here too.
  const buyable = new Set(candidates(ctx).map((g) => g.id))
  for (const c of ctx.combos) {
    const mine = c.gifts.filter((id) => ids.includes(id))
    if (!mine.length) continue
    const more = c.gifts.filter((id) => !have.has(id) && buyable.has(id)).map((id) => ctx.giftsById.get(id)!)
      .filter((g) => { const x = scoreGift(g, ctx); return x.fit > 0 || x.synergy })
    const held = c.gifts.filter((id) => have.has(id)).length
    if (more.length) {
      out.push(`${mine.map((id) => ctx.giftsById.get(id)?.name ?? id).join(' and ')} ${mine.length > 1 ? 'are' : 'is'} part of the ${c.name} (${held}/${c.gifts.length}): ${more.slice(0, 3).map((g) => g.name).join(', ')} can be bought here too`)
    }
  }
  return out
}
