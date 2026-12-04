import { describe, expect, it } from 'vitest'
import { gameData } from './data'
import { parseRoute } from './route'

describe('parseRoute', () => {
  it('reads a gift page from the path, with or without the trailing slash', () => {
    expect(parseRoute('/gifts/lunar-memory/', '')).toEqual({ kind: 'gift', id: 'lunar-memory' })
    expect(parseRoute('/gifts/lunar-memory', '')).toEqual({ kind: 'gift', id: 'lunar-memory' })
  })

  it('reads a gift page from the hash (the one-file copy opened from disk)', () => {
    expect(parseRoute('/C:/Users/x/GesellschaftMD.html', '#/gifts/thrill')).toEqual({ kind: 'gift', id: 'thrill' })
  })

  it('is the main site for anything else', () => {
    expect(parseRoute('/', '')).toBeNull()
    expect(parseRoute('/', '#welcome')).toBeNull()
    expect(parseRoute('/gifts/', '')).toBeNull()
    expect(parseRoute('/gifts/Lunar Memory/', '')).toBeNull()
    expect(parseRoute('/gifts/a/b/', '')).toBeNull()
  })

  it('every gift id fits in a page address', () => {
    for (const g of gameData.gifts) expect(parseRoute(`/gifts/${g.id}/`, '')).toEqual({ kind: 'gift', id: g.id })
  })
})
