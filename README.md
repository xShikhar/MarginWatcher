# MarginWatch · Indian earnings research

**Which earnings reports should an analyst read first?** MarginWatch ranks Indian companies by the estimated risk of an operating margin decline, shows what changed per ₹100 of sales and links the numbers to the underlying filings.

[Download the offline walkthrough](https://github.com/xShikhar/MarginWatcher/raw/refs/heads/main/docs/tour.html) · [Two-minute demo](INTERVIEW.md) · [Backend measurements](BACKEND.md) · [Deployment security](SECURITY.md) · [Interface audit](DESIGN.md) · [Architecture](ARCHITECTURE.md) · [Evaluation](EXPOSURES.md) · [Run locally](#run-the-website)

Open the downloaded HTML file in a browser to explore a dated example and try the margin threshold calculator. The full app runs locally and collects filings while the service is running. Links to 127.0.0.1 open the local app.

![The ranked review list and the reported margin of the first company](docs/home.png)

## Price terminal

Open [Terminal](http://127.0.0.1:4173/#terminal) on the local service. Pick a stock from the watchlist or search by BSE code, symbol or name. Switch between candlesticks and the area chart, hover to inspect a bar, scroll or pinch to zoom, and drag to pan. Choose the expand button for a larger chart. The star updates the browser watchlist. Save monitoring changes in Alerts.

- **Prices and depth** use one private [V3 connection](https://upstox.com/developer/api-documentation/v3/get-market-data-feed/). The selected stock gets five levels where available. Up to four recently focused instruments can share detailed updates. Watchlist prices and five indices use lighter subscriptions. Changes are batched for the UI over 150 ms. This interval is not an end-to-end latency guarantee. The exchange must report an open session for the Live label. Check the last trade timestamp on thinly traded stocks. The Trades tab shows up to 12 observed samples. It can miss trades between updates.
- **Charts** update the active bar from recent trades. Completed one-minute bars are reconciled by timestamp. A new bar can show unknown volume until its matching feed or history arrives. During the trading session, quotes and history are rechecked about every six and 35 seconds respectively. If the remote request takes longer than 300 ms and local prices exist, a labelled BSE daily preview appears until the requested interval is ready. A bounded, in-memory cache speeds up return visits to six recent views. The chart has no simulated ticks in normal use.
- **Working in Terminal**. Press / to search or use ↑ and ↓ to change the selected watchlist stock. Open Plan under the chart to enter a hypothetical long or short position. The share count is the smaller of what fits your cash limit and your risk budget at your specified stop, rounded down to whole shares. The calculation assumes execution at the exact entered prices and excludes fees, leverage and slippage. Changing instruments clears the plan. Select News or Ratios below the chart to load [company news](https://upstox.com/developer/api-documentation/get-news/) and [sector comparisons](https://upstox.com/developer/api-documentation/get-key-ratios/) on demand. These are snapshots and coverage varies.
- **Optional local icons**. With Python 3 and the local Compose service running under project name `marginwatch-app`, run `npm run icons`. The installer verifies a pinned archive from the [listed company logo directory](https://github.com/shareperks/indian-listed-company-logos), filters SVG elements and indexes by exact ISIN. It writes only to the local volume. Reload after 30 seconds if an initial request missed the pack. Restart the service after replacing an existing pack. Images load near the viewport from your local server. Missing marks use initials. Logo rights belong to their owners. Review rights before any redistribution.
- **Reading the values**. The official daily close can differ from the last intraday candle. Watchlist trends use up to ten BSE closing prices. EMA 20 is calculated from bar closes. The session VWAP overlay estimates the volume-weighted typical price from the displayed interval's candles. The buy and sell shares use reported aggregate quantities, which can differ from the five visible depth levels. After hours the visible book may be incomplete.
- **Private use**. Keep personal quotes, screenshots, exported CSVs and the token out of public demos. Use the daily mode without a private feed for a public demo and review all redistribution rights before publishing. See [security settings](SECURITY.md). This workspace has no order entry or execution.
- **Verification**. Run `npm test` for offline data and entitlement checks. With a populated, connected local service and Chrome available, run `npm run test:terminal` to check chart controls, watchlist switching, CSV export, themes and mobile layouts in a temporary browser profile.

Charts use [TradingView Lightweight Charts™](https://www.tradingview.com/) under Apache 2.0. Copyright (с) 2025 TradingView, Inc.

## What the analyst can do

| Question | Workflow |
| --- | --- |
| Where should I start? | Choose the review budget, rank pending results and inspect the last five comparable quarters. Home defaults to at least ₹500 crore of quarterly sales and five available quarters when eligible companies exist. **All ranks** preserves access to the full list. |
| What changed? | Open a company, compare operating costs with a year ago and verify the source. Check whether peers experienced similar cost increases. |
| Did management mention the input? | Inspect the exact passage and page retrieved from a report or call. Separate references to purchases from sales, hedging and financing. |
| Was the warning useful? | Inspect the pre-result ranking and track incoming outcomes. Compare hits at the same review budget with a simple last-margin rule. |

### Scale and evidence

The [28 December 2026 capture](docs/signals.png) shows **19,062 validated statements across 1,715 issuers** with 1,201 open forecasts. The collector was still running. A separate saved cohort contained 694 forecasts. A later source audit raised four-source coverage from 4 to 106 companies, including 74 with a speaker match. Rechecks do not change a recorded prediction. [Coverage definitions](COVERAGE.md)

The cost experiment produced 643 historical predictions on 77 held-out tickers. Of these, 609 had observed outcomes. Top-20% precision was **66.9% versus 65.9%** for the baseline. At 30% the comparison was **62.2% versus 62.6%**. Both uncertainty intervals included zero. The experiment stayed separate from the main ranking. [Test protocol](research/PROTOCOL-45.md) · [All denominators and limitations](EXPOSURES.md)

<details>
<summary>Inspect the filing, signal audit and phone layout</summary>

![Company margin change, forecast threshold and cost bridge](docs/company.png)

![Signal coverage at capture and after a source recheck](docs/signals.png)

<img src="docs/mobile.png" width="345" alt="Company review on mobile"> <img src="docs/dark.png" width="610" alt="Home in dark mode">

</details>

**Built with** Python, SQL, SQLite, Node.js, Fastify, TypeScript, React, ONNX MiniLM and Docker. See [the interface audit](DESIGN.md), [prior release checks](RELEASE-46.md) and the [source audit](COVERAGE.md).

## Start with one company

1. Open [Home](http://127.0.0.1:4173/#home) after starting the service. Review the first company or search by name. The chart uses reported numbers and leaves gaps where quarterly data is unavailable.
2. Compare the next warning threshold with last year's margin. Check the costs and open the source filing. A fall from 12% to 10% is two percentage points, or ₹2 less operating profit per ₹100 of sales.
3. Star the company, then save monitoring in [Alerts](http://127.0.0.1:4173/#alerts). Use **Tools** for company analysis, pricing scenarios, portfolio holdings, AI search, replay and validation. [Market](http://127.0.0.1:4173/#desk) still opens the full stock scanner.

The homepage uses the existing earnings model. The experimental Signals model has a separate saved ranking. On held-out companies the latter reached 69.57% precision versus 66.67% for the simple rule at a 20% review budget. The uncertainty interval for the difference crossed zero. Future outcomes remain a separate test. See the [case study and interview demo](CASE-STUDY.md).

## Research releases

**Release 4.3** adds [Earnings signals](http://127.0.0.1:4173/#history/signals). Inspect commodity prices, outlook passages, comparable sector costs, exchange notices and price moves available before each forecast. Check the fresh-company test and the new prospective cohort separately. Read the [4.3 guide](RELEASE-43.md) and [pre-scoring protocol](research/PROTOCOL-43.md) for timing, coverage and limitations.

**Release 4.2** adds a [results monitor](http://127.0.0.1:4173/#history/monitor), [held-out company evaluation](http://127.0.0.1:4173/#history/validation), a seasonal ranking, a profit threshold calculator and a year-over-year cost breakdown. See the [release guide](RELEASE-42.md) and [test protocol](research/PROTOCOL-42.md). The new rank remains a trial until there is prospective evidence.

**Release 4.1** adds seven years of Indian filing indexes, a model that combines regression with boosted trees, configurable review budgets, a permanent record of pre-result forecasts and a local Upstox setup tool. Open the [India earnings lab](http://127.0.0.1:4173/#history) and [alert inbox](http://127.0.0.1:4173/#alerts). Read the [operating guide](RELEASE-4.md) for credential handling, deployment, model testing and limitations.

The original watchlist starts with consolidated statements for 12 Indian companies in ten industries. Supported BSE filings can refresh these companies and add new ones. Price coverage extends to thousands of eligible traded equities. Earnings replay stays reproducible across eight historical quarters of US filings, 8,133 test observations and 1,386 issuers. Browser-local holdings persist after reload. Private comparison figures remain in memory for one tab.

## Run the website

Start Docker Desktop or another Linux container engine with Docker Compose. Run the following from the project root.

~~~sh
docker compose -p marginwatch-app up --build --detach --wait
~~~

Open [MarginWatch](http://127.0.0.1:4173). The container accepts connections through the loopback interface. Check its status with the [readiness probe](http://127.0.0.1:4173/health/ready). Stop this project's service with the following command.

~~~sh
docker compose -p marginwatch-app down
~~~

On a fresh install the historical archive starts empty. Try [Apollo Tyres](http://127.0.0.1:4173/#analysis/APOLLOTYRE), pricing scenarios or earnings replay while the collectors run. External sources can rate-limit downloads. The repository excludes live SQLite databases, private holdings, broker credentials and raw training archives. Local AI retrieval uses the [included model](model/NOTICE.md). See [Upstox and hosting](RELEASE-46.md#private-setup) for optional setup.

### Run with Node instead

Use Node 24.14 or later in the 24.x line and npm. Keep port 4173 free or set PORT to an available port. The build needs the bundled research outputs. The raw machine learning inputs and Python are optional for web development.

~~~sh
npm ci
npm run build
npm test
npm start
~~~

For local frontend development, use **npm run dev** in place of the production server. Open [the Vite development page](http://127.0.0.1:5173). The dev server proxies /api to the local backend. Restart after changing the server or snapshot.

## Demonstrate the project

Use the [90-second walkthrough](CASE-STUDY.md) for a first visit. To inspect ingestion, open [Market → Results](http://127.0.0.1:4173/#results). Check source timestamps, then search for 544987 if that filing is available. Inspect the reported XBRL fields, export them and follow the issuer. In Ask AI, choose the original watchlist to look for rising sales and falling margins. Select Apollo Tyres to check a management discussion of raw material costs. The additional scenarios below use the original September 2026 snapshot. Set MW_LIVE=off for a frozen reproduction.

1. **[Company analysis](http://127.0.0.1:4173/#analysis/APOLLOTYRE)** opens Apollo Tyres. Switch to Per ₹100 and toggle the prior period. Materials went from ₹46.38 to ₹53.23 per ₹100 year over year. Switch to quarterly comparison. Materials fell from ₹55.28 in June. This is why the comparison period matters. Hover or focus a flow label for the breakdown. Open the margin bridge to verify the calculation.
2. **[Pricing simulator](http://127.0.0.1:4173/#pricing/APOLLOTYRE)** starts with a 5% materials increase, 100% exposure, one month of delay and a proposed 3% price increase. The projected profit shortfall is ₹52.71 crore. Preserving profit requires roughly 3.99% on remaining sales. Preserving the margin requires 4.25%. Select any cell in the 49-scenario table or adjust the sliders. Check the volume and timing assumptions before using a result.
3. **[Earnings replay](http://127.0.0.1:4173/#replay)** starts with September 2025. Export the shortlist, reveal outcomes and inspect Crocs. Prior impairments illustrate why a correct warning can coexist with a bad level forecast. Try Missed drops. Switch between precision and recall and select the 5% review budget. At that smaller workload the classifier caught 323 declines in 410 reviews, versus 304 for the simple rule. The main 20% test favored the simple rule. The 5% comparison is exploratory.
4. **[Research](http://127.0.0.1:4173/#research)** shows the coverage audit, alternative methods and missing-outcome sensitivity. Read [the research guide](research/README.md) for exact formulas, model design, sources, reproduction commands and limitations.

Press Ctrl K or Command K to search by company, ticker, industry or cost. Arrow keys and Enter select matches. Escape closes a dialog. The moon button changes the theme. On small screens, use the bottom navigation. The watchlist also appears below the analysis. Help includes the classic offline HTML edition.

## Privacy and limitations

The private comparison and scenario inputs stay in the tab. Reloading clears the entries. The theme and followed tickers persist locally. Exports are saved to the user's device. Search terms for filings and replay and questions typed in Ask AI go to your server. Infrastructure logs can contain URLs. Keep confidential information out of search and questions.

Operating profit in the India interface is a proxy. It calculates operating revenue minus total expenses plus finance costs. Depreciation remains, other income is excluded, and company-defined operating profit may differ. The pricing experiment fixes volume, mix and other costs. The US study uses reported operating income divided by revenue. Its ranking is computed by the included Python research pipeline. The app does not claim validated prediction for India, causation or investment returns. PDF passages supply context only.

Local Compose defaults to a loopback-only workspace. Named accounts and server-side monitoring rules are supported. Public cloud startup requires a private account directory. Review the data terms, deployment access controls and capacity needs before offering a public service.

## Files

| Path | Purpose |
|---|---|
| src/ | React, TypeScript, Motion, original SVG charts, UI and scenario calculations |
| server/api.mjs | Fastify API, filtered CSV exports, static asset delivery and health checks |
| server/snapshot.mjs | Snapshot builder, reconciliation checks and summary generation |
| research/ | Indian statements, SQL, Python model code, evaluation artifacts and the original offline edition |
| research_export.py | Converts the checked Indian statements and June comparatives to web inputs |
| tests/ | Calculation tests, API tests, end-to-end Chrome tests and preview generator |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Request paths, deployment, scaling choices and trade-offs |
| .github/workflows/verify.yml | Build and test workflow for a future GitHub repository |

## Validate

Against a running local instance with a populated archive, run `node research/check-live.mjs` to compare the homepage with the filing archive, measure missing data, verify timing and report observed and pending results separately. PowerShell users can run `$env:TEST_URL='http://127.0.0.1:4173'` followed by `npm run test:home` to check the first visit against the live data. A fresh install starts collecting filings and may take time to populate. The home browser suite requires an open earnings ranking. See the [five-second pilot](CASE-STUDY.md) to test comprehension.

Run **npm run build** before the web test commands. The browser suite requires installed Google Chrome. It runs a temporary server on a free port unless TEST_URL points to a running deployment. The tests use synthetic private input and the historical datasets.

~~~sh
npm test
npm run test:browser
node --test research/app.test.js
python -m pip install -r research/requirements.txt
python -m unittest discover -s research -v
~~~

The API suite checks every combination of eight periods, three ranking methods and eight review budgets. It verifies that hidden answers are absent from the pre-reveal response and CSV. Browser coverage includes charts, filtering, calculations, keyboard search, exports and responsive layouts from 320 to 1920 CSS pixels. Browser automation is a functional check. It cannot establish compliance with every accessibility requirement or production capacity.

## Sources and design credits

- [OpenFundex by ttchopper](https://huggingface.co/datasets/ttchopper/openfundex) supplies cleaned US statements from [SEC data](https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The project filters records, constructs historical comparisons and ranks, and evaluates a new label.
- Derived coverage and exploratory diagnostics use [Fliar Research India](https://huggingface.co/datasets/HarshitKZ/india-quarterly-results-2019-2026) and [Fliar Research US](https://huggingface.co/datasets/HarshitKZ/us-quarterly-earnings-2019-2026), under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). This package is for noncommercial research. Check the terms before commercial use.
- The [India source ledger](research/data/india.csv) links each selected filing. Issuers are identified by name, ticker and letter marks. No issuer endorsement is implied.
- DM Sans, Inter and IBM Plex Mono are served locally through Fontsource. Interface icons come from Lucide. Installed packages include the applicable licenses.
- The motion design draws on [IBM Carbon's motion guidance](https://carbondesignsystem.com/elements/motion/overview/), [Tableau visualization transitions](https://www.tableau.com/blog/bring-your-data-life-viz-animations) and [Motion shared layouts](https://motion.dev/docs/react-layout-animations). The pre-rendered illustration on Home is independent of financial data. In the cost analysis, the revenue ribbons and waterfall use actual figures. The chart responds to period changes and honors reduced-motion settings.
