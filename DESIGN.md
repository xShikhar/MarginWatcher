# MarginWatch 4.7 · Interface audit

The main task is deciding which report to open. The [home screen](docs/home.png) gives an analyst a company, a five-quarter chart and a direct route to the source of a warning. The [offline tour](docs/tour.html) follows ITC from the review list to an expense breakdown and a check of the evidence.

## What changed

| Area | Decision and reason |
| --- | --- |
| First visit | State the risk in terms of earnings per ₹100 of sales. The spotlight can move through up to five ranked companies. Its chart and review button follow the selection. |
| Screening | Sort by rank, sales growth, operating margin or margin change. Keep the original rank visible when sorting or filtering. A user can see why a company appears first in a narrower list. |
| Company research | [Place reported quarters beside the forecast](docs/company.png). Show the target period and threshold, keep gaps in incomplete histories and let keyboard users inspect individual observations. Signed bars explain which costs changed. |
| Supporting evidence | [Show coverage](docs/signals.png) against the size of the saved group, distinguish original and rechecked values and separate speaker matches. The coverage bars say how many records have evidence. They say nothing about forecasting accuracy. |
| Market and alerts | Use dates and text alongside price changes and status colours. Flag extreme sales growth for a check of the comparison period. Give portfolio users an explicit starting action when they have no holdings. |
| Navigation | Keep frequent destinations visible. On [phones](docs/mobile.png), put them along the bottom. Find a company with Ctrl or Command + K. Search Tools by name or task and press Enter to open the first result. |

## Visual direction

I studied [Wealthsimple](https://winners.webbyawards.com/2017/websites/general-websites/financial-servicesbanking/24503/wealthsimple-website) and [Betterment](https://winners.webbyawards.com/2014/websites/general-websites/financial-servicesbanking/146255/betterment) for how to introduce financial decisions in plain language. [Market Map](https://www.informationisbeautifulawards.com/showcase/6628-market-map) prompted the question of which comparisons should be visible before opening a company. The [Equiduct case study](https://several.pro/en/works/equiduct/) was a reference for visual identity across a trading product.

- **Colour.** Midnight blue frames the navigation. Cobalt marks actions and selected states. Orange identifies the current chart point. Gains and losses retain separate colours, with signs and labels. The [dark theme](docs/dark.png) has dedicated badge, text, chart and surface colours.
- **Type.** DM Sans for headings, Inter for reading, IBM Plex Mono for short technical labels. Fonts are served locally.
- **Motion.** [Ribbon.tsx](src/Ribbon.tsx) draws an original line illustration on a canvas when its container changes size. Pointer movement translates the existing drawing. The illustration is decorative, hidden from screen readers and independent of the financial series. Reduced motion disables pointer response and entrance effects. The spotlight only changes company on request.

## Verification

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
