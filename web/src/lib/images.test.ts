import { describe, expect, it } from 'vitest'
import { hasUptieArt, identityArt } from './images'
import type { Identity } from './types'

const id = (name: string, rarity: number) => ({ name, rarity, sinner: 'Faust' }) as unknown as Identity

describe('identity art', () => {
  it('base LCB Sinner identities have no Uptie III art to ask the wiki for', () => {
    expect(hasUptieArt(id('LCB Sinner Faust', 1))).toBe(false)
    expect(hasUptieArt(id('W Corp. L3 Cleanup Agent Faust', 3))).toBe(true)
  })
  it('Uptie art file names end in _Uptied', () => {
    expect(identityArt(id('LCB Sinner Faust', 1), 240, 'uptie')).toContain('LCB_Sinner_Faust_Uptied.png')
  })
})
