// Gifts the game has removed, frozen here so tests of the logic they exercised keep working
// whatever the daily wiki update brings. Tests should never depend on a gift staying in the game.
import type { Fusion, GameData, Gift } from '../types'

/**
 * "Cultivation: Cut, File, Carve, Polish" (removed in the December 2026 patch, as of the
 * wiki data from 2026-12-04): a slot gift for #6 whose all-allies part needs a Family
 * Hierarch Candidate, fused from Spring Cultivation's three Virtues.
 */
export const CULTIVATION: Gift = {
  id: 'cultivation-cut-file-carve-polish',
  name: 'Cultivation: Cut, File, Carve, Polish',
  sin: 'gloom',
  tier: 4,
  cost: 399,
  keyword: 'Rupture',
  secondary_keyword: null,
  status_effects: ['Rupture', 'Offense Level Up', 'Defense Level Up', 'Haste', 'Protection'],
  traits: [],
  needs: [],
  applies: [],
  attack_types: [],
  affinities: [],
  affinity_bonus: [],
  team_gate: false,
  effect: '[Effects apply only to #6 Deployed Identity]\n\n'
    + 'When using an Attack Skill(including E.G.O Skills) that inflicts Rupture Potency or Rupture Count to win a clash, '
    + 'heal 20 HP, gain 3 Offense Level Up, and gain 3 Defense Level Up next turn (once per turn)\n'
    + '- If this unit is a Family Hierarch Candidate: apply 1 Haste, 1 Protection, and 3 Offense Level Up to all allies, including this unit',
  max_level: 0,
  upgrades: [],
  pools: ['themed'],
  theme_packs: [],
  events: [],
  fusion_recipe: ['virtue-zhi', 'virtue-yong', 'virtue-ren'],
  other_sources: [],
  wiki_url: 'https://limbuscompany.wiki.gg/wiki/List_of_E.G.O_Gifts',
  icon: 'Cultivation Cut, File, Carve, Polish Gift.png',
}

const CULTIVATION_RECIPE: Fusion = { result: CULTIVATION.id, ingredients: ['virtue-zhi', 'virtue-yong', 'virtue-ren'] }

/** `data` with the retired gifts (and their recipes) added back, for tests that need them. */
export function withRetiredGifts(data: GameData): GameData {
  const has = (id: string) => data.gifts.some((g) => g.id === id)
  return {
    ...data,
    gifts: has(CULTIVATION.id) ? data.gifts : [...data.gifts, CULTIVATION],
    fusions: data.fusions.some((f) => f.result === CULTIVATION.id) ? data.fusions : [...data.fusions, CULTIVATION_RECIPE],
  }
}
