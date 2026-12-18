// After `vite build`: a small HTML file for every gift at dist/gifts/<id>/index.html, plus
// dist/sitemap.xml and dist/robots.txt (Finley, 2026-12-04: a page per gift people can share and
// search engines can find).
//
// Each file is the normal index.html with the gift's own title, description and link-preview tags,
// so a link pasted in Discord or found on Google shows the gift, not the home page. The app itself
// then draws the page (lib/route.ts reads /gifts/<id>/ from the address). Cloudflare serves these
// files as they are; any other path still gets index.html (wrangler.jsonc).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const SITE = (process.env.SITE_URL ?? 'https://gesellschaftmd.com').replace(/\/$/, '')
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const gifts = JSON.parse(readFileSync(fileURLToPath(new URL('../../data/gifts.json', import.meta.url)), 'utf8'))
const template = readFileSync(join(dist, 'index.html'), 'utf8')

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'EX']
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const oneLine = (s) => s.replace(/\s+/g, ' ').trim()
function clip(s, n) {
  if (s.length <= n) return s
  const cut = s.slice(0, n - 1)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20))}…`
}

if (!/<title>[^<]*<\/title>/.test(template)) {
  console.error('dist/index.html has no <title> to replace.')
  process.exit(1)
}

function page({ title, description, path }) {
  const url = `${SITE}${path}`
  const tags = [
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="GesellschaftMD" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta name="twitter:card" content="summary" />`,
  ].join('\n    ')
  return template
    .replace(/\s*<meta name="description"[^>]*>/, '')
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>\n    ${tags}`)
}

let count = 0
const urls = [`${SITE}/`]
for (const g of gifts) {
  if (!/^[a-z0-9-]+$/.test(g.id)) continue
  const kind = [g.tier ? `Tier ${ROMAN[g.tier] ?? g.tier}` : null, g.keyword ?? 'General'].filter(Boolean).join(' ')
  const path = `/gifts/${g.id}/`
  const description = clip(`${kind} E.G.O gift in Limbus Company's Mirror Dungeon: ${oneLine(g.effect ?? '')}`, 160)
  const dir = join(dist, 'gifts', g.id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), page({ title: `${g.name} · E.G.O gift · GesellschaftMD`, description, path }))
  urls.push(`${SITE}${path}`)
  count++
}

writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}
</urlset>
`)
writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`Wrote ${count} gift pages, sitemap.xml and robots.txt for ${SITE}.`)
