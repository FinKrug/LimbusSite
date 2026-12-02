# Testing GesellschaftMD

## Automated tests

Run them from `web/`:

```
npm test                   # 423 Vitest tests (site logic)
npm run build              # type check + production build
npm run lint
```

From the repo root, `python -m unittest discover -s tests -t .` runs the scraper tests.

The class features are covered by these test files in `web/src/lib/`:

| Feature | File | Tests |
|---|---|---|
| Owned identities and E.G.O (req 1) | `myidentities.test.ts`, `myegos.test.ts` | 13 |
| "Only identities I own" filter, Rankings, Worth getting next (req 3) | `rankings.test.ts` | 8 |
| Parallel Superposition planner (req 4), including the case where everything is at 0 | `adversity.test.ts` | 11 |
| Feedback reports and run snapshots (req 5) | `feedback.test.ts` | 7 |
| Error handling: blocked pop-up, offline, failed saves, Try again (t11) | `sync.test.ts`, `syncproblem.test.ts` | 13 |
| Rapid repeated taps: one save, no duplicate "Got it" (t12) | `sync.test.ts`, `tapguard.test.ts` | 5 |

### Firestore rules

The security rules for the feedback collection are tested against the Firebase emulator:

```
firebase emulators:start --only auth,firestore --project demo-limbussite   # repo root
node scripts/check-rules.mjs                                                 # in web/
```

That runs 20 checks, and every line should say PASS. Signed-out players can send a valid report, but bad types, empty or overlong messages, fake user ids, client timestamps, extra fields and snapshots over 300,000 characters are all refused. Nobody but the owner can read reports, and the owner can only change a report's status.

## Manual checklist: Chrome and Firefox

Do this on https://gesellschaftmd.com in both browsers, ticking each column. Use a private window for the signed-out steps.

| # | Step | Expected | Chrome | Firefox |
|---|---|---|---|---|
| 1 | Open the site signed out | Home page loads, no errors | ☐ | ☐ |
| 2 | Sync › Sign in with Google | Pop-up opens, you're signed in, header says Synced | ☐ | ☐ |
| 3 | Block pop-ups for the site, then sign in | "Your browser blocked the Google sign-in window" with Try again and Sign in on Google's page; either one works after allowing | ☐ | ☐ |
| 4 | Home › My identities: mark 3 identities | "Saving to your account…" with a spinner, then "✓ Saved to your account" | ☐ | ☐ |
| 5 | Reload, then open the site in the other browser signed in | The same 3 are marked | ☐ | ☐ |
| 6 | E.G.O tab: mark 2, switch back and forth | The lists fade in; marks are kept | ☐ | ☐ |
| 7 | Import from screenshots with an in-game identity screenshot | The cards are found; Mark N as owned adds them | ☐ | ☐ |
| 8 | Team & lineups with nothing marked (private window) | Build says "From every identity · mark yours →", and the link opens My identities | ☐ | ☐ |
| 9 | Team & lineups with identities marked: Only mine, Build a keyword | The team uses only owned identities (plus base ones) | ☐ | ☐ |
| 10 | Rankings › Best E.G.O gifts › Any team | Every gift listed, with a dashed line after the ones that suit every team | ☐ | ☐ |
| 11 | Start an EXTREME 15-floor run, floor 10, Boss › Next | Adversities: 6 cards slide in with Take / Maybe / Skip and reasons | ☐ | ☐ |
| 12 | Switch Safe / Balanced / Push | The plan, score and meter change | ☐ | ☐ |
| 13 | Run settings › Struggling in fights on, Safe | The plan may take nothing; the side panel explains why | ☐ | ☐ |
| 14 | DevTools › Network › Offline, then mark an identity | The header says Offline, and a bar says your changes are kept on this computer | ☐ | ☐ |
| 15 | Go back online | It saves by itself and the bar goes away | ☐ | ☐ |
| 16 | Double-click "Got it" on a Before the run gift | Only one gift is added | ☐ | ☐ |
| 17 | Header › Feedback, signed out: send an Idea | "✓ Thanks! Your feedback was sent." Sending again within 30 s says Wait | ☐ | ☐ |
| 18 | Gifts for your team › Bad pick? on a gift | The dialog is about that gift, with its rank. What's attached lists your team, run and gifts | ☐ | ☐ |
| 19 | Untick "Attach my run" and send | The report arrives without a snapshot | ☐ | ☐ |
| 20 | As the owner: Home › Settings › Feedback inbox | The reports are listed, and the status can be changed | ☐ | ☐ |
| 21 | Open snapshot on a report | A new tab with a purple banner shows the player's data on the screen they sent it from. Your own data is unchanged after closing it | ☐ | ☐ |
| 22 | Phone width (DevTools device mode) | The feedback dialog, adversity cards and My identities fit with no sideways scrolling | ☐ | ☐ |

## Checked in this cloud session (2026-12-02)

These were run against the Firebase emulator with Playwright.

**Chromium:**
- Steps 1, 2 and 4 to 5 (sign in, mark, saved, reload).
- Step 3, simulating a blocked pop-up.
- Step 8.
- Steps 10 and 11.
- Step 13: Struggling + Safe shows "skip all 6 after this floor".
- Steps 14 and 15.
- Step 16: a double-click added one gift.
- Steps 17 and 18: double-clicking Send stored one report.
- Steps 20 and 21: the owner's inbox, then Open snapshot. The owner's own data was unchanged afterwards, and a non-owner opening a snapshot link is refused.
- Step 22 at 390 px.

**Firefox (headless):**
- Marking identities and reloading, signed-out feedback, and the adversity cards all worked with no errors.
- Sign-in couldn't be tested this way: the emulator's sign-in page returned auth/internal-error in headless Firefox. Check Firefox sign-in by hand on the live site (steps 2 to 5).

Step 7 (screenshot import) has its own tests on real screenshots (`idscreenshot`, `egoscreenshot`).
