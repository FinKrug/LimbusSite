// t12: a double click, or a fast second tap, on a button that adds or records something
// ("Got it", "I took it", Send feedback) counts once. Without this, the first click can
// re-rank a list and slide another "Got it" under the pointer, which the second click
// then presses too. Opt in with the data-tap-once attribute; +/- steppers aren't affected.

/** A second press within this many ms of the first is ignored. */
export const TAP_GAP = 500

/**
 * Whether a click should be ignored. `detail` is the browser's click count (2 on a double
 * click, wherever it lands); `lastAt` is when this same button was last pressed.
 */
export function shouldSwallow(detail: number, now: number, lastAt: number | undefined): boolean {
  return detail > 1 || (lastAt !== undefined && now - lastAt < TAP_GAP)
}

export function installTapGuard(doc: Document = document): void {
  const last = new WeakMap<Element, number>()
  doc.addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest?.('[data-tap-once]')
    if (!el) return
    const now = performance.now()
    if (shouldSwallow(e.detail, now, last.get(el))) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    last.set(el, now)
  }, true)
}
