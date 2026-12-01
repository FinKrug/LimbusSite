import { describe, expect, it } from 'vitest'
import type { Ego } from './ego'
import { gameData } from './data'
import { ownedIdentitySet } from './myidentities'
import { ANY_TEAM_MIN, genericTeam, getNextPicks, giftsFor, ownedKeywordTeams, rankEgosOverall, rankGiftsOverall, rankIdentitiesOverall } from './rankings'
import { CORE_KEYWORDS } from './types'

describe('best gifts for any team', () => {
  const list = rankGiftsOverall(gameData)

  it('ranks every gift, best first', () => {
    expect(list.length).toBeGreaterThan(gameData.gifts.length * 0.8)
    for (let k = 1; k < list.length; k++) expect(list[k - 1].overall).toBeGreaterThanOrEqual(list[k].overall)
    // Lunar Memory helps any team, and is the best gift there is.
    expect(list[0].gift.name).toBe('Lunar Memory')
  })

  it('filters by keyword and by "any team"', () => {
    const burn = giftsFor(list, 'Burn').slice(0, 10)
    expect(burn.filter((g) => g.gift.keyword === 'Burn').length).toBeGreaterThanOrEqual(3)
    const any = giftsFor(list, 'any')
    expect(any).toHaveLength(list.length)
    expect(any[0].anyTeam).toBeGreaterThanOrEqual(ANY_TEAM_MIN)
    expect(any.every((g, i) => i === 0 || any[i - 1].anyTeam >= g.anyTeam)).toBe(true)
  })
})

describe('identities', () => {
  it('ranks all of them', () => {
    const r = rankIdentitiesOverall(gameData.identities)
    expect(r).toHaveLength(gameData.identities.length)
    expect(r[0].score).toBeGreaterThanOrEqual(r[r.length - 1].score)
  })

  it('suggests identities you do not own that improve your teams', () => {
    const owned = ownedIdentitySet([], gameData.identities)
    const picks = getNextPicks(gameData, owned)
    expect(picks.length).toBeGreaterThan(0)
    for (const p of picks) {
      expect(owned.has(p.identity.id)).toBe(false)
      expect(owned.has(p.replaces.id)).toBe(true)
      expect(p.identity.sinner).toBe(p.replaces.sinner)
    }
    // With everything owned there is nothing left to get.
    expect(getNextPicks(gameData, new Set(gameData.identities.map((i) => i.id)))).toEqual([])
  })

  it('rates the teams you can build from what you own', () => {
    const base = ownedKeywordTeams(gameData, ownedIdentitySet([], gameData.identities))
    const all = ownedKeywordTeams(gameData, new Set(gameData.identities.map((i) => i.id)))
    expect(base.map((t) => t.keyword).sort()).toEqual([...CORE_KEYWORDS].sort())
    const best = (ts: typeof base) => Math.max(...ts.map((t) => t.score))
    expect(best(all)).toBeGreaterThan(best(base))
  })
})

describe('general rankings', () => {
  it('ranks gifts for a stand-in team, not particular identities', () => {
    const team = genericTeam('Poise')
    expect(team).toHaveLength(7)
    expect(team.every((i) => i.traits.length === 0 && i.status_effects.join() === 'Poise')).toBe(true)
    // Fusion results are ranked too.
    const ranked = new Set(rankGiftsOverall(gameData).map((g) => g.gift.id))
    expect(gameData.fusions.every((f) => ranked.has(f.result))).toBe(true)
  })

  it('ranks every E.G.O, cheaper ones ahead when they hit as hard', () => {
    const r = rankEgosOverall(gameData.egos ?? [])
    expect(r).toHaveLength((gameData.egos ?? []).length)
    expect(r[0].score).toBe(1)
    for (let k = 1; k < r.length; k++) expect(r[k - 1].score).toBeGreaterThanOrEqual(r[k].score)
    const base: Ego = { id: 'x', name: 'X', sinner: 'Yi Sang', grade: 'HE', sin: 'wrath', sanity: 20, statuses: [], wiki_url: '', cost: null,
      skill: { type: 'Slash', base: 10, coin_power: 5, coins: 2, weight: 1, statuses: [] } }
    const [cheap, dear] = rankEgosOverall([{ ...base, id: 'cheap', cost: { wrath: 4 } }, { ...base, id: 'dear', cost: { wrath: 12 } }])
    expect(cheap.ego.id).toBe('cheap')
    expect(dear.score).toBeLessThan(cheap.score)
  })
})

describe('stand-in teams favour no attack type (Finley, 2026-11-16)', () => {
  it('Punctured, Crushed and Sundered Memory rank alike', () => {
    const list = rankGiftsOverall(gameData)
    const v = ['Punctured Memory', 'Crushed Memory', 'Sundered Memory'].map((n) => list.find((g) => g.gift.name === n)!.overall)
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.05)
  })
})

