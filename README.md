# MarginWatch

**Which earnings reports should an analyst read first?** MarginWatch ranks upcoming Indian results by the risk of losing at least ₹2 in operating profit per ₹100 of sales year over year. Open a company to check the costs and source filing, then compare saved forecasts with actual results.

[Interview guide and résumé bullets](INTERVIEW.md) · [Research audit](QUALITY.md) · [System design](docs/ARCHITECTURE.md) · [Deployment boundaries](SECURITY.md)

![Earnings review with the ITC example and ranked Indian companies](docs/home.png)

## Try it in two minutes

1. [Download the offline walkthrough](https://github.com/xShikhar/MarginWatcher/raw/refs/heads/main/docs/tour.html) and open the saved HTML in a browser. No account, database or API token is needed. The example uses dated December 2026 captures.
2. Inspect [ITC’s reported margin](docs/company.png). A fall of 12.59 percentage points in September is a reported fact. The next test concerns December. Try a hypothetical 27.72% and 27.73% and see which one triggers the warning.
3. In the local app, **Review** opens the queue, **Companies** shows history and sources, and **Outcomes** compares frozen ranks with subsequent filings. **More** houses supporting research, lists and alerts.

## What the evidence supports

Three held-out company panels covered **289 tickers and 2,334 forecasts over 11 shared quarters**, March 2024 to September 2026. The model combines ridge logistic regression and shallow boosted trees using 24 financial features. Each training window uses only outcomes published by the forecast cutoff.

- **Probability quality.** On 2,178 originally resolved forecasts, Brier loss fell from 0.177584 for a smoothed frequency estimate to 0.167245 for the ensemble, a **5.8% relative reduction**.
- **Review capacity.** Accounting checks and source retries recovered 12 outcomes while keeping ranks fixed. There are now 2,190 resolved cases and 144 unknowns. At 20% capacity the model found 290 declines against 291 for carry-forward. At 30% both found 406. The shortlist has no demonstrated consistent advantage.
- **Forward evaluation.** One local cohort contains 199 frozen December forecasts. Its fixed readout begins 12 March 2027 IST. Historical results do not establish prospective performance, trading returns or analyst time savings.

Run `python -B research/verify-results.py` with Python 3.11+ to verify the arithmetic from [aggregate tables](research/results/india-411/). The [research review](QUALITY.md) distinguishes the public checks from replays requiring private filing archives.

## Run locally

With Docker Compose and a Linux container engine, run the following in the repository root. Keep the same project name to reuse a private volume.

~~~sh
docker compose -p marginwatch-app up --build --detach --wait
~~~

Alternatively, use Node.js 24.14+ on the Node 24 line and npm. On Windows PowerShell, use npm.cmd if needed.

~~~sh
npm ci
npm run build
npm start
~~~

Open [MarginWatch locally](http://127.0.0.1:4173/). A fresh live archive starts empty. Try the [Apollo Tyres example](http://127.0.0.1:4173/#analysis/APOLLOTYRE) while the collectors run. Materials rose from ₹46.38 to ₹53.23 per ₹100 of sales year over year. Compare with June to see why the date matters.

Use `npm run dev` for development. Stop Compose with `docker compose -p marginwatch-app down`. The named volume persists. The service checks BSE announcements and results on a default 90-second interval and rebuilds NSE history on its own schedule. Source availability and rate limits affect freshness. [Readiness](http://127.0.0.1:4173/health/ready) checks the packaged data. [Alerts](http://127.0.0.1:4173/#alerts) shows feed status.

## Verify a checkout

Build first. The browser checks use an installed Chrome. The Python research tests require the dependencies below. [Continuous integration](.github/workflows/verify.yml) also verifies the tour, private sessions, simulated filing updates and container startup.

~~~sh
npm test
node --test research/app.test.js
npm run test:pilot
npm run test:browser
python -m pip install -r research/requirements.txt
python -B -m unittest discover -s research -v
python -B research/verify-results.py
~~~

## Explore the project

| Area | Start here |
| --- | --- |
| Models and data | [Forecast timing](server/indian-model.mjs), [24 inputs and ensemble](server/ensemble.mjs), [evaluation](server/review-budget.mjs), [forward ledger](server/forward.mjs) |
| Product and sources | [Interface](docs/DESIGN.md), [disclosure ingestion](docs/LIVE.md), [MiniLM attribution](model/NOTICE.md), [case study](docs/CASE-STUDY.md) |
| Research | [Evidence coverage](docs/COVERAGE.md), [cost study](docs/EXPOSURES.md), [US replay](research/README.md), [earlier releases](docs/history/) |
| Optional personal tools | [Market desk](docs/DESK.md), [terminal and private feed](docs/TERMINAL.md), [performance observations](docs/BACKEND.md) |

This is a local research release. Live databases, raw archives, personal broker data, feedback keys, private holdings and secrets stay outside Git. Public and authenticated configurations disable personal market data. Check [source permissions and pilot conditions](QUALITY.md) before external use.

## Sources and design credits

- [OpenFundex by ttchopper](https://huggingface.co/datasets/ttchopper/openfundex) supplies cleaned US statements from [SEC data](https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The project filters records, constructs historical comparisons and ranks, and evaluates a new label.
- Derived coverage and exploratory diagnostics use [Fliar Research India](https://huggingface.co/datasets/HarshitKZ/india-quarterly-results-2019-2026) and [Fliar Research US](https://huggingface.co/datasets/HarshitKZ/us-quarterly-earnings-2019-2026), under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). This package is for noncommercial research. Check the terms before commercial use.
- The [India source ledger](research/data/india.csv) links each selected filing. Issuers are identified by name, ticker and letter marks. No issuer endorsement is implied.
- DM Sans, Inter and IBM Plex Mono are served locally through Fontsource. Interface icons come from Lucide. Installed packages include the applicable licenses.
- The motion design draws on [IBM Carbon's motion guidance](https://carbondesignsystem.com/elements/motion/overview/), [Tableau visualization transitions](https://www.tableau.com/blog/bring-your-data-life-viz-animations) and [Motion shared layouts](https://motion.dev/docs/react-layout-animations). In the cost analysis, the revenue ribbons and waterfall use actual figures. The chart responds to period changes and honors reduced-motion settings.
- Charts use [TradingView Lightweight Charts™](https://www.tradingview.com/) under Apache 2.0. Copyright (с) 2025 TradingView, Inc.
