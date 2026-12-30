# 4.11 workflow update

The daily path is Review → Companies → Outcomes. The review table starts below a compact summary with a source-based chart on desktop. Small screens skip this chart on the queue and retain the detailed chart in company history. The original decorative ribbon and fourteen-entry menu have been retired from the main workflow. Source documents, saved lists and research remain in More. See [the release review](../QUALITY.md) for evidence and test scope.

The earlier design notes below describe prior iterations.

# MarginWatch · Interface audit

## Terminal review · 4.10

**Market** screens daily closes. **Terminal** gives the selected stock the centre of the page. On desktop a watchlist sits beside the chart, with depth and session statistics on the other side. On phones the chart comes first and the benchmark strip scrolls horizontally. Stock marks fall back to initials. Price timestamps, source status and the label on a temporary daily preview help distinguish an intraday bar from a closing price.

The [browser workflow](../tests/terminal-browser.mjs) exercises chart controls, search, the planner, trade samples, company context, device sizes and dark mode. A separate local check covered 12 widths from 320 to 1,460 pixels. Personal quote screenshots stay out of the repository. See [the Terminal guide](TERMINAL.md) and [performance observations](BACKEND.md#terminal-delivery--410).

## Earnings interface audit · 4.7.1

The screenshots and measurements below document the earlier earnings workflow. The offline tour is a dated example.

The main task is deciding which report to open. The [home screen](home.png) gives an analyst a company, a five-quarter chart and a direct route to the source of a warning. The [offline tour](tour.html) follows ITC from the review list to an expense breakdown and a check of the evidence.

## What changed

| Area | Decision and reason |
| --- | --- |
| First visit | State the risk in terms of earnings per ₹100 of sales. The spotlight can move through up to five ranked companies. Its chart and review button follow the selection. |
| Screening | Sort by rank, sales growth, operating margin or margin change. Keep the original rank visible when sorting or filtering. A user can see why a company appears first in a narrower list. |
| Company research | [Place reported quarters beside the forecast](company.png). Show the target period and threshold, keep gaps in incomplete histories and let keyboard users inspect individual observations. Signed bars explain which costs changed. |
| Supporting evidence | [Show coverage](signals.png) against the size of the saved group, distinguish original and rechecked values and separate speaker matches. The coverage bars say how many records have evidence. They say nothing about forecasting accuracy. |
| Market and alerts | Use dates and text alongside price changes and status colours. Flag extreme sales growth for a check of the comparison period. Give portfolio users an explicit starting action when they have no holdings. |
| Navigation | Keep frequent destinations visible. On [phones](mobile.png), put them along the bottom. Find a company with Ctrl or Command + K. Search More by name or task and press Enter to open the first result. |

## Visual direction

I studied [Wealthsimple](https://winners.webbyawards.com/2017/websites/general-websites/financial-servicesbanking/24503/wealthsimple-website) and [Betterment](https://winners.webbyawards.com/2014/websites/general-websites/financial-servicesbanking/146255/betterment) for how to introduce financial decisions in plain language. [Market Map](https://www.informationisbeautifulawards.com/showcase/6628-market-map) prompted the question of which comparisons should be visible before opening a company. The [Equiduct case study](https://several.pro/en/works/equiduct/) was a reference for visual identity across a trading product.

- **Colour.** Midnight blue frames the navigation. Cobalt marks actions and selected states. Orange identifies the current chart point. Gains and losses retain separate colours, with signs and labels. The [dark theme](dark.png) has dedicated badge, text, chart and surface colours.
- **Type.** DM Sans for headings, Inter for reading, IBM Plex Mono for short technical labels. Fonts are served locally.
- **Motion.** The company chart changes on request. The analysis views load chart motion separately and respect reduced-motion settings.

## Returning to the review list

The signed-in workspace keeps one rankings snapshot in memory for Home and company search. A change to the filing timestamp triggers a fresh request when that snapshot is in use. The page keeps the current list visible during the update. The live event stream stays connected when switching tabs inside the app.

On a persistent server the first request for each completed archive saves the public Home projection in SQLite. During a restart the server can return this dated list while the history worker is starting. The list expires after 36 hours. A completed archive takes precedence, including one with zero rows. There is no fallback on a fresh installation or when history is disabled. Saved snapshots contain company results and public rankings only. Opening a company still requires the current archive.

Home and Earnings skip the full market catalogue until a feature needs it. The stock scanner runs on market pages. The analysis and earnings charts load their animation code on demand. The shared navigation uses CSS transitions.

With a populated local service, run `npm run test:cache` for deterministic revision and navigation checks. Use `npm run test:performance` to measure Chrome in a new profile on first open and two company-to-Home round trips. Set `$env:CPU_RATE = '4'` in PowerShell to emulate a slower CPU. The readiness time ends when the spotlight link becomes visible. The test reports decoded API response sizes, frame intervals and approximate JavaScript heap size. The heap figure excludes graphics memory, the rest of Chrome and Docker.

## Earlier interface verification

The local Chrome audit covers 18 pages and four dialogs at 390 and 1440 CSS pixels, in light and dark themes. Each of the **88 combinations** passed the selected axe-core WCAG 2.0 and 2.1 A and AA rules with no detected violations or page-level horizontal overflow. Visual review also caught issues with control spacing, empty states and screens captured during loading. A separate test checks 16 routes at four widths down to 320 pixels, keyboard controls, navigation, sorting and reduced motion.

Run these checks with Chrome installed and a populated local archive at `http://127.0.0.1:4173`. The interface audit uses an isolated browser page to load axe-core. It does not change the server's content security policy. Reports and screenshots stay in the ignored `preview/` folder.

```powershell
npm run test:design
npm run test:home
$env:AUDIT_LABEL = 'standard'
$env:INVERT_WIDTH = '0'
npm run test:interface
$env:AUDIT_LABEL = 'reverse'
$env:INVERT_WIDTH = '1'
npm run test:interface
node tests/tour-browser.mjs
```

These checks cover sampled Chrome states. Screen-reader testing, testing on physical phones and usability sessions with analysts remain open. The dated captures can differ from today's rankings as the filing archive grows.
