// "Load this snapshot" (t16), part 1: runs before anything else (first import in main.tsx).
// With ?snapshot=<feedback id> in the address, the page swaps localStorage for an empty
// in-memory store, so a player's snapshot can be opened without touching the owner's own
// saved data, and nothing done in that tab is kept. lib/sandbox.ts then fills it in.
// No imports here on purpose: it must run before any other module reads storage.

/** The feedback id this tab is showing, or null on a normal visit. */
export const sandboxId: string | null = (() => {
  if (typeof location === 'undefined') return null
  const id = new URLSearchParams(location.search).get('snapshot')
  return id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null
})()

/** A Storage that lives only in memory (gone when the tab closes). */
export class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() { return this.map.size }
  key(index: number): string | null { return [...this.map.keys()][index] ?? null }
  getItem(key: string): string | null { return this.map.has(key) ? this.map.get(key)! : null }
  setItem(key: string, value: string): void { this.map.set(key, String(value)) }
  removeItem(key: string): void { this.map.delete(key) }
  clear(): void { this.map.clear() }
}

if (sandboxId && typeof window !== 'undefined') {
  Object.defineProperty(window, 'localStorage', { value: new MemoryStorage(), configurable: true })
}
