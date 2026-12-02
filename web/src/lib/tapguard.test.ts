import { describe, expect, it } from 'vitest'
import { TAP_GAP, shouldSwallow } from './tapguard'

describe('tap guard (t12: rapid repeated taps count once)', () => {
  it('lets a first press through', () => {
    expect(shouldSwallow(1, 1000, undefined)).toBe(false)
  })
  it('ignores the second click of a double click, even on another button', () => {
    expect(shouldSwallow(2, 1000, undefined)).toBe(true)
    expect(shouldSwallow(3, 1000, 900)).toBe(true)
  })
  it('ignores a fast second tap on the same button, not a slow one', () => {
    expect(shouldSwallow(1, 1000 + TAP_GAP - 1, 1000)).toBe(true)
    expect(shouldSwallow(1, 1000 + TAP_GAP, 1000)).toBe(false)
  })
})
