# GesellschaftMD (formerly LimbusSite)

A Mirror Dungeon helper for Limbus Company: pick your team and the E.G.O gifts you
already have, and it recommends which gifts to take, which theme packs to enter or
skip, and what to fuse. Live at **https://gesellschaftmd.com**.

## Tech stack

| Part | What it uses |
|---|---|
| Web app (`web/`) | React 19, TypeScript, Vite 8; all scoring runs in the browser |
| Sign-in and saved data | Firebase Authentication (Google sign-in) and Cloud Firestore |
| Hosting | Cloudflare Worker with static assets; every push to `main` deploys |
| Game data (`scraper/`, `data/`) | Python scraper of the Limbus Company Wiki's MediaWiki API, run daily by GitHub Actions |
| Tests | Vitest (site), Python `unittest` (scraper), Firebase emulator (security rules) |

## Prerequisites

- **Node.js 22.12 or newer** (20.19+ also works) with npm
- **Git**
- Optional: **Python 3.10+**, only to re-scrape the game data (the data is already in `data/`)
- Optional: **Java 21+** and the **Firebase CLI** (`npm install -g firebase-tools`), only for the
  local database emulator and the security-rules tests

## Install

```
git clone https://github.com/FinKrug/LimbusSite.git
cd LimbusSite/web
npm install
```

## Run

From `web/`:

```
npm run dev
```

Then open http://localhost:5173. That's all you need: the game data is committed, and the site
works without signing in (your data is saved in the browser). Signing in with Google works on
`localhost` against the live Firebase project.

## Environment variables

They live in `web/.env`, which is committed because every value in it is public (they end up in
the site's JavaScript; `firestore.rules` is what keeps each account's data private).
`web/.env.example` lists them all.

| Variable | Needed? | What it is |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | Yes (already set) | Firebase web app API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes (already set) | Firebase sign-in domain |
| `VITE_FIREBASE_PROJECT_ID` | Yes (already set) | Firebase project id |
| `VITE_FIREBASE_APP_ID` | Yes (already set) | Firebase web app id |
| `VITE_FIREBASE_EMULATOR` | No | Set to `1` to use the local Firebase emulators instead of the real project |
| `VITE_FIREBASE_APPCHECK_KEY` | No | reCAPTCHA v3 site key for Firebase App Check (spam protection for feedback) |
| `LIMBUS_SCRAPER_UA` | No | User-Agent the scraper sends to the wiki |

## Database setup

The site uses **Cloud Firestore**, with two collections:

- `users/{uid}`: one player's saved data (team, lineups, gifts, owned identities and E.G.O, run).
  Only that signed-in player can read or write it.
- `feedback/{id}`: feedback reports. Anyone can create one; only the site owner can read them.

The rules are in `firestore.rules`. There is no schema to create: documents are made on first save.

**Use the live project (default):** nothing to do; `web/.env` already points at it.

**Use the local emulator (no Google account needed):**

```
firebase emulators:start --only auth,firestore --project demo-limbussite   # repo root, leave running
```

then in another terminal, from `web/`:

```
VITE_FIREBASE_EMULATOR=1 npm run dev          # macOS/Linux
set VITE_FIREBASE_EMULATOR=1&& npm run dev    # Windows cmd
```

**Use your own Firebase project:** see "Cloud sync setup" in [web/README.md](web/README.md)
(create the project, turn on Google sign-in and Firestore, copy its web config into `web/.env`,
then `firebase deploy --only firestore:rules`).

## Run the tests

| What | Where | Command |
|---|---|---|
| Site tests (Vitest) | `web/` | `npm test` |
| Type check, lint and production build | `web/` | `npm run build` and `npm run lint` |
| Scraper tests | repo root | `python -m unittest discover -s tests -t .` |
| Firestore security rules | repo root, then `web/` | `firebase emulators:start --only auth,firestore --project demo-limbussite`, then `node scripts/check-rules.mjs` (every line should say PASS) |

## Build and deploy

`npm run build` (in `web/`) writes the production site to `web/dist/`, including a page per gift and
a sitemap. Cloudflare Workers Builds runs it and `npx wrangler deploy` on every push to `main`.
`npx wrangler dev` serves the production build locally. Details: "Putting it online" in
[web/README.md](web/README.md).

## Roadmap

1. **Data scraper** (`scraper/`): pulls gift, theme-pack, fusion and identity data
   from the [Limbus Company Wiki](https://limbuscompany.wiki.gg) into `data/`.
2. **Web app** (`web/`): team picker, owned-gift tracker, and rankings for gifts, theme
   packs and fusions. See [web/README.md](web/README.md).
3. **Desktop overlay**: the same logic in an always-on-top window, optionally reading the screen.

## Refreshing the game data

The data in `data/` updates itself every day (see "Automatic updates" below). To refresh it by hand:

```
python -m scraper          # repo root: re-scrape the wiki into data/
```

## Running the scraper

Needs Python 3.10+ and no extra packages.

```
python -m scraper                  # fetch from the wiki -> data/
python -m scraper --offline        # rebuild from cached responses (no network)
python -m scraper.tiers            # rebuild the Mirror Dungeon identity ranking from data/tiers/*.txt
python -m scraper.icons            # rebuild the gift icon atlas for Import gifts (needs: pip install pillow)
python -m scraper --skip-identities
python -m scraper --skip-egos        # don't fetch E.G.O pages
python -m scraper --skip-events      # don't fetch Mirror Dungeon event pages
python -m unittest discover -s tests -t .
```

Re-run it after each game patch, once the wiki has caught up.

### Automatic updates

`.github/workflows/update-data.yml` does this for you every day: it re-scrapes the wiki (data,
gift icons, identity and E.G.O art, tier ranking), and only if something changed it checks that no
data went missing (`scripts/check_counts.py`), runs all scraper and site tests plus the build, and
commits the new data to `main`. Cloudflare then redeploys gesellschaftmd.com. Nothing changed, or
any step failed: nothing is committed (GitHub emails you about failures). Run it by hand from
GitHub > Actions > "Update game data" > Run workflow. The tier lists (`data/tiers/*.txt`) are
still updated by hand.

## Where the data comes from

| Output | Wiki source |
|---|---|
| `data/gifts.json` | [Module:EgoGift/data](https://limbuscompany.wiki.gg/wiki/Module:EgoGift/data) for each gift's sin, tier, cost, keyword and effect, plus [Module:EgoGiftList/data](https://limbuscompany.wiki.gg/wiki/Module:EgoGiftList/data) for where it drops |
| `data/theme_packs.json` | [List of Floor Themes](https://limbuscompany.wiki.gg/wiki/List_of_Floor_Themes) and each "<Name> Theme Pack" page (floors, full gift pool), plus exclusives from Module:EgoGiftList/data |
| `data/fusions.json` | Module:EgoGiftList/data (fusion recipes), plus the Super Shop recipe for Lunar Memory (`scraper/build.py`, `SPECIAL_FUSIONS`) |
| `data/egos.json` | Pages in [Category:E.G.O](https://limbuscompany.wiki.gg/wiki/Category:E.G.O): sinner, grade, sin and statuses from categories; resource cost, Sanity and skill numbers from the page (`scraper/egos.py`, read loosely; missing costs fall back to typical ones for the grade) |
| `data/events.json` | Pages in [Category:Mirror Dungeon Events](https://limbuscompany.wiki.gg/wiki/Category:Mirror_Dungeon_Events): each event's choices, sin checks (`adv`/`disadv` thresholds, identity bonuses) and what each result gives (gifts, Cost, fights, damage), with follow-up choices nested and second rolls (a check inside a result: Cozy Bed's 50% roll, retries) as `then`, plus theme-pack bosses' own combat events from their enemy pages (`boss`, `packs`; `scraper/events.py`) |
| `data/adversities.json` | The Mounting Adversities table on the wiki's [Mirror Dungeon](https://limbuscompany.wiki.gg/wiki/Mirror_Dungeon) page: the adversities offered after clearing floors 10–14 of a 15-floor EXTREME run, with effect, Adversity Score, tier (`Mark of Fire I`/`II`) and whether a higher tier replaces the lower one (`scraper/adversities.py`). The site's Adversities step rates them for your team (`web/src/lib/adversity.ts`) |
| `data/identities.json` | Pages in [Category:Identities](https://limbuscompany.wiki.gg/wiki/Category:Identities) and their categories; skills 1-3 (sin, power, copies, and which statuses land on the enemy vs. the unit itself) and the defense skill (Guard / Evade / Counter, its sin and power) from each page (`scraper/skills.py`) |
| `data/meta.json` | Timestamp, wiki revision IDs and counts for this run |
| `data/report.txt` | Warnings: names that didn't match, theme packs with no wiki page, etc. |

`data/raw/` caches every API response so `--offline` works. It's git-ignored.

Only gifts that can drop in a current Mirror Dungeon run are written. Story Dungeon gifts
and retired "(Legacy)" versions are skipped, and so is content removed from the game
(`scraper/removed.py`: the Pilgrimage of Compassion pack and its gifts, from the wiki's
"Removed Content" category). Pass `--include-unobtainable` to keep them.
Full details stay on the wiki: every record has a `wiki_url`, and only the base effect
text is stored, for tooltips and scoring.

### Records

```jsonc
// gifts.json
{
  "id": "hellterfly-s-dream",
  "name": "Hellterfly's Dream",
  "sin": "wrath",               // wrath | lust | sloth | gluttony | gloom | pride | envy
  "tier": 2,                    // 1-5 (6 = EX)
  "cost": 198,
  "keyword": "Burn",            // Burn, Bleed, Tremor, Rupture, Sinking, Poise, Charge, Slash, Pierce, Blunt, or null
  "secondary_keyword": null,
  "status_effects": ["Burn"],   // every status the effect text mentions
  "traits": [],                 // affiliations the effect is built for, e.g. ["The Thumb"]
  "effect": "When applying Burn Potency ...",
  "max_level": 2,               // number of upgrades (+, ++)
  "pools": ["main"],            // main | themed | extreme | cursed | fusion
  "theme_packs": [],            // ids of packs this gift is exclusive to
  "events": [{ "name": "Ardor Blossom Moth", "wiki_url": "..." }],
  "fusion_recipe": null,        // or [ingredient gift ids]
  "wiki_url": "https://limbuscompany.wiki.gg/wiki/List_of_E.G.O_Gifts#:~:text=Hellterfly%27s%20Dream",
  "icon": "Hellterfly’s Dream Gift.png"   // icon file on the wiki (imgname + " Gift.png", no "(MD)")
}
// theme_packs.json
{ "id": "the-outcast", "name": "The Outcast", "pool": "themed", "group": "Canto Themes",
  "floors": { "normal": [1, 1], "hard": [1, 1] },   // null = not offered / unknown
  "gifts": ["ebony-brooch-md", ...],                 // exclusive to this pack
  "gift_pool": ["hellterfly-s-dream", ...],          // everything it can give
  "wiki_url": "..." }
// fusions.json
{ "result": "soothe-the-dead", "ingredients": ["ashes-to-ashes", "dust-to-dust", "secret-cookbook"] }
{ "result": "lunar-memory", "ingredients": ["sundered-memory", "punctured-memory", "crushed-memory"],
  "any_of": { "count": 2, "from": ["fragment-of-hellfire", ...] }, "super_shop": true }
// identities.json
{ "id": "lcb-sinner-yi-sang", "name": "LCB Sinner Yi Sang", "sinner": "Yi Sang", "rarity": 1,
  "affinities": ["envy", "gloom", "sloth"], "keywords": ["Sinking"], "status_effects": [...],
  "traits": ["LCB"], "skills": [{ "slot": 1, "name": "...", "sin": "gloom", "type": "Blunt", "base": 4,
  "coin_power": 3, "coins": 2, "copies": 3, "weight": 1, "statuses": ["Sinking"],
  "enemy": ["Sinking"], "self": [] }, ...], "wiki_url": "..." }
```

Gifts have no wiki pages of their own, so `wiki_url` links to the gift list page and
uses a text fragment (`#:~:text=`) to jump to the gift's name. Theme pack links are only
stored after checking the page exists. A pack's `gift_pool` comes from the "E.G.O Gift
Rates" section of its page; the scraper reads the rendered page and matches known gift
names, so it doesn't depend on the wiki's templates. Gift `traits` are found by matching
identity affiliations (with short forms like "Heishou - Wu") followed by "Identities". Identity `keywords` holds only the seven build
keywords; event-only units the wiki gives no rarity or affinity are left out.

## Notes

- The scraper uses the MediaWiki API at about one request per second and sends an
  identifying User-Agent with a contact, as [wiki.gg's Automation policy](https://support.wiki.gg/wiki/Automation_policy)
  asks (override it with the `LIMBUS_SCRAPER_UA` environment variable). It stays well under the policy's
  125 API requests a minute, downloads pictures one a second, and on a 429 waits for `Retry-After` (at least 5 s).
  A full run is about 100 requests (mostly theme pack pages), so roughly two minutes.
  `--skip-packs` skips the pack pages.
- Identity data has sin affinities and keywords (from page categories) and each skill's sin,
  type, power, coins and copies (from the page), but not passives' numbers.

## License

Copyright (c) 2026 Finley Krug. **All rights reserved.** The code is public so it can be
read, not reused: copying, modifying, hosting or redistributing it needs written permission
(see [LICENSE](LICENSE)). The game data in `data/` is adapted from the
[Limbus Company Wiki](https://limbuscompany.wiki.gg) and shared under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Limbus Company and its
artwork belong to Project Moon; this is an unofficial fan project.
