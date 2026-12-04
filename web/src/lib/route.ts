// Pages with their own web address (Finley, 2026-12-04: a page per gift that people can share and
// search engines can find). Everything else stays one page whose screen is kept in localStorage.
//
// On the site a gift page lives at /gifts/<id>/ (the build also writes a small HTML file there, with
// the gift's title and description, for link previews: scripts/gift-pages.mjs). The one-file copy
// (GesellschaftMD.html, opened from disk) can't have paths, so it uses #/gifts/<id> instead.
import { useEffect, useState, type MouseEvent } from 'react'

export type Route = { kind: 'gift'; id: string } | null

const GIFT_PATH = /^\/gifts\/([a-z0-9-]+)\/?$/
const GIFT_HASH = /^#\/gifts\/([a-z0-9-]+)\/?$/

/** Opened from disk (the one-file copy) or anywhere paths can't be served. */
function hashOnly(): boolean {
  return typeof location !== 'undefined' && location.protocol === 'file:'
}

/** The page the address points at, or null for the main site. */
export function parseRoute(pathname: string, hash: string): Route {
  const h = GIFT_HASH.exec(hash)
  if (h) return { kind: 'gift', id: h[1] }
  const p = GIFT_PATH.exec(pathname)
  if (p) return { kind: 'gift', id: p[1] }
  return null
}

export function readRoute(): Route {
  if (typeof location === 'undefined') return null
  return parseRoute(location.pathname, location.hash)
}

/** Address of a gift's page. */
export function giftHref(id: string): string {
  return hashOnly() ? `#/gifts/${id}` : `/gifts/${id}/`
}

/** Address of the main site (any screen; which one is kept in localStorage). */
function homeHref(): string {
  return hashOnly() ? location.pathname + location.search : '/'
}

const listeners = new Set<() => void>()
function emit() { for (const f of listeners) f() }

/** Go to a page (a gift's, or null for the main site), adding it to the browser's history. */
export function navigate(to: Route, { replace = false } = {}) {
  const href = to ? giftHref(to.id) : homeHref()
  // A link from inside the site: Back can come back here.
  const state = { gmd: true }
  if (replace) history.replaceState(state, '', href)
  else history.pushState(state, '', href)
  emit()
  window.scrollTo(0, 0)
}

/** We got to this page from another page of the site, so the browser's Back returns there. */
export function cameFromSite(): boolean {
  return typeof history !== 'undefined' && (history.state as { gmd?: boolean } | null)?.gmd === true
}

/** The current page; re-renders on Back/Forward and on navigate(). */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(readRoute)
  useEffect(() => {
    const update = () => setRoute((r) => {
      const next = readRoute()
      return r?.kind === next?.kind && r?.id === next?.id ? r : next
    })
    listeners.add(update)
    window.addEventListener('popstate', update)
    window.addEventListener('hashchange', update)
    return () => {
      listeners.delete(update)
      window.removeEventListener('popstate', update)
      window.removeEventListener('hashchange', update)
    }
  }, [])
  return route
}

/**
 * Props for a link to a gift's page: a real link (middle-click and "copy link" work), but a plain
 * click stays in the page instead of reloading the site.
 */
export function giftLinkProps(id: string) {
  return {
    href: giftHref(id),
    onClick: (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      navigate({ kind: 'gift', id })
    },
  }
}
