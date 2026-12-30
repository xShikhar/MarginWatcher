> Archived release notes. See the [current guide](../../README.md) for setup and [current results](../../QUALITY.md) for the latest evaluation.

# MarginWatch 4.3 | Signals between earnings releases

> Historical release notes. The figures and interface descriptions belong to this release. For the current app, use the [README](../../README.md), [Terminal guide](../TERMINAL.md) and [deployment security guide](../../SECURITY.md).

[Open Signals](http://127.0.0.1:4173/#history/signals) · [Configure monitoring](http://127.0.0.1:4173/#alerts) · [Previous forecast cohort](http://127.0.0.1:4173/#history/monitor)

## An analyst's workflow

1. Choose the share of companies your team can review. In Signals, choose **Differs from last margin**. Review the priority changes and open the source statement and year-ago filing. The trigger is a decline of at least two percentage points in the consolidated operating margin proxy. The proxy retains depreciation and excludes finance costs. This is a review queue, with no stock-return target.
2. Open **What moved the ranking?** to see how the fitted model adjusted the seasonal score. Positive contributions raise priority. An issuer can still move down if others move up more. Availability itself can affect the score. Missing evidence can be associated with size or reporting practice.
3. Review the cost proxy, applicable expense exposure, outlook candidates, reporting peers, price movement and dated notices. Check the linked transcript for the speaker and horizon. Review missing data before drawing conclusions. Move the cost share slider to run a hypothetical stress test. It leaves the stored forecast unchanged.
4. Follow companies of interest and save monitoring in Alerts. The in-app inbox can report new classified disclosures, candidate outlook passages and new proxy moves of at least 10% across three monthly observations. Monitoring requires the service and volume to stay online. No external messages are sent.
5. **Since the forecast** shows later evidence separately. **Prospective results** compares the three methods on the same captured group at the selected review budget. Only an original matching consolidated NSE result released after capture counts. Export the saved ranks for an external review.

## Four data sources

- **Commodities.** Original monthly [World Bank Pink Sheets](https://www.worldbank.org/en/research/commodity-markets) provide the last three monthly prices from each dated PDF. Observations enter on the next UTC day. Sheets older than 58 days are excluded. Explicit industry mappings approximate exposures such as rubber for tyres and coal for cement. They are hypotheses about exposure. Currency, hedges, contracts, inventory lags and the issuer's actual procurement mix remain unknown. Only enter an unhedged cost share supported by your own analysis.
- **Guidance.** [NSE corporate announcements](https://www.nseindia.com/companies-listing/corporate-filings-announcements) supply timestamps and original call documents. PDF text is checked for first-person forward-looking language, topics, numbers and horizons. Question and disclaimer filters reduce false matches. The ranking uses features of the first qualifying candidate. The method does not verify speaker identity or reconcile a management target to audited results. Scans without usable text and unprocessed PDFs get separate statuses. The collection uses a bounded sample for research. Transcript availability differs across issuers and between the samples.
- **Sector pressure.** Dated NSE industry metadata and original consolidated results identify comparable reporters. The model uses the median year-over-year change in peer margins, input and staff cost shares, and sales growth, with at least three other eligible issuers. The issuer under review is excluded. The historical test uses development peers only. Exchange classifications may have been corrected or reclassified since publication.
- **Between filings.** Categorised announcements after the input filing capture orders, capacity changes, disruptions, litigation and management changes. [NSE price reports](https://www.nseindia.com/all-reports) supply sampled equity closes and turnover since quarter end, plus a post-filing return when enough observations exist. Old history uses Fridays. The collector also checks recent weekdays. It rejects wrong-date files, large jumps and long gaps. Raw closes can still be affected by corporate actions. These price observations are periodic.

## Model and decision

Every historical ranking uses the first matching original filing available by the end of day 70 IST. The prior seasonal model supplies a score fitted on earlier public outcomes. The new regularised logistic model learns additional adjustments from earlier out-of-fold scores and dated evidence. After comparing zero, half and full adjustments during development, we retained half the adjustment. Every score is a ranking statistic. It has no probability interpretation.

The new sample was selected by deterministic hash from original index records. It excludes the previous experiment and development symbols. The test checks BSE code, ticker and ISIN again after reading the filings. Dates overlap development, so unseen issuers differ from a future-quarter test. Local checksums support reproduction. We did not register the test with a third party.

## Fresh-company evaluation · 28 December 2026 IST

**4.3 led the simple rule at both primary budgets. Neither passed the consistency requirement.** The seasonal model already accounts for much of the difference. Keep the signals as context and a trial ordering. Avoid claims about persistent superiority or trading returns.

| Budget | New ranking | Seasonal 4.2 | Last margin | Difference vs last margin | Paired quarter range, 95% |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20% | 112/161 · 69.57% | 111/161 · 68.94% | 108/162 · 66.67% | +2.90 pp | −1.50 to +7.39 |
| 30% | 158/241 · 65.56% | 158/242 · 65.29% | 157/245 · 64.08% | +1.48 pp | −0.48 to +3.46 |
| 5% secondary | 33/43 · 76.74% | 33/43 · 76.74% | 25/42 · 59.52% | +17.22 pp | 0.00 to +29.95 |
| 10% secondary | 61/81 · 75.31% | 60/81 · 74.07% | 52/81 · 64.20% | +11.11 pp | +3.39 to +19.34 |

Denominators include only selected companies with observed outcomes. Both primary budgets required more hits, higher precision, more wins than losses across quarters, and a positive lower bound on the paired quarter range. Neither budget cleared all four conditions. A separate resampling of issuer histories gave −3.76 to +8.92 points at 20% and −0.85 to +4.03 points at 30%. These are sensitivity checks with limited independent periods.

- Of the 112 selected symbols, 1,602 of 1,737 indexed reports passed validation. We removed 93 overlapping reports by identity. The fresh panel had 851 ranked company-quarters across 101 issuers, 793 observed outcomes across 100 issuers, 275 drops and 11 target quarters. The model development set had 3,422 observed outcomes across 15 scored quarters.
- **At 20%**, each ranking had 174 slots. The new ranking won six quarters, lost four and tied once against the simple rule. Each chose 41 different names, with 24 vs 20 drops in these differing selections.
- **At 30%**, each had 260 slots. The new ranking won five quarters, lost three and tied three times. Its 20 different picks had eight drops versus seven for the flat rule. Five of those 20 new selections had missing outcomes versus one for the rule. That difference matters.
- **Against 4.2**, only three selections per method changed at each budget. The changes added one hit at 20% and none at 30%. The new sources cannot be credited with the entire gain over the simple rule.
- **With one signal group removed and every other fitted weight fixed**, omitting market activity lost one hit at both budgets. Omitting guidance lost one at 30%. Omitting sector costs gained one at 30%. Commodity prices and disclosure categories had no change in total hits at these budgets. Small differences do not establish cause and effect.
- Across 851 fresh rows, 174 had a mapped commodity, 267 an outlook candidate, 242 comparable sector peers, 679 usable market windows and 186 relevant developments. Just 34 had all four types, counting market activity or an announcement as the fourth. Guidance collection was prioritised differently in the training and transfer archives. This makes coverage a meaningful limitation when estimating incremental value.

The collector analysed 60 original commodity sheets and 225 distinct market sessions. The test used a frozen database, so ongoing downloads cannot alter these results. The live archive was expanded after validation. The next genuinely forward-looking check is the new cohort saved before the December quarter ended.

## A practical demonstration

Open [Action Construction Equipment](http://127.0.0.1:4173/#history/signals/532762), one of four current forecasts with all four evidence types at capture. The review trigger was a consolidated operating margin of 12.14% or lower. The available input-cost proxy was copper, down 9.43% across three observations in the [December World Bank sheet](https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Pink-Sheet-December-2026.pdf). The peer group's median year-over-year margin change was −2.98 points. The stock rose 12.22% in the sampled market window. These are separate pieces of evidence.

[Page 13 of the call](https://nsearchives.nseindia.in/corporate/ACE_17112026145618_TRANSCRIPTQ2FY2027.pdf#page=13) contains a specific EBITDA target in an answer by Sorab Agarwal. Inspect the preceding question for scope. A product or segment EBITDA target is different from the consolidated operating-margin proxy, which retains depreciation. Never compare the two as if they were the same metric.

The capture contained 694 companies. Of these, 87 had a usable commodity proxy, 53 an outlook candidate, 155 peer pressure and 670 market activity. Four had all four evidence groups at the forecast cutoff. Labels and ranks do not change as more evidence is found later.

### Attribution limitation

Inspection identified a passage in [JK Lakshmi Cement's call on page 7](https://nsearchives.nseindia.in/corporate/JKLASHMI_09112026131901_Transcript.pdf#page=7) that reads like an analyst comparison and was flagged as a possible management statement. After evaluation we added a separate review of speaker names against executive titles in the opening pages of the original PDF. A badge marks a matched name and title. This heuristic can still be wrong. Other passages remain unverified. This check has no effect on the historical test, which contains noisy candidates. A new evaluation would be needed to measure its predictive impact.

## Operations

On this machine use the existing local Docker Compose project. After a restart, start Docker Desktop and run the following commands in the project directory if necessary.

    docker compose -p marginwatch-app up --build --detach --wait
    npm run upstox -- status

The archived financial and signal pipelines work without an Upstox token. For optional quotes run npm run upstox and enter the token only at the hidden prompt. Keep credentials out of chat and source control. Leave the named volume intact.

The signal worker runs outside the HTTP request loop and persists data in signals43.sqlite. The current NSE notice window refreshes approximately every five minutes. Hourly checks cover recently available market files. Monthly price reports are checked about every six hours after the queue drains. The worker processes selected transcript documents in the background. New NSE filings are checked separately by the earnings collector. The browser refreshes Signals once a minute and shows collector delays. Network errors, throttling, exchange schedules, extraction failures and validation can delay updates. Fresh installations require backfill. The service is a local single-host application with SQLite and durable storage. A commercial rollout still needs data rights review, production access controls, reliability measurements and pilot users.

## Reproduce the test

Extract the separate research inputs ZIP into the MarginWatch-Web folder in a clean copy of the release. It supplies accepted public filing fields, the split manifest and the frozen evidence database. This is a local audit pack. Check source terms before sharing or redistributing the data. No user account or broker database is included. Use Node 24.14 or later and Python 3.11 or later.

    npm ci
    node research/test43.mjs
    python -B research/audit43.py
    npm run build
    npm test

The code verifies [the test protocol](../../research/PROTOCOL-43.md), [source hashes](../../research/seal43.json), the development input and the sample manifest before scoring. The wall-clock evaluation timestamp will differ. Check both CSV digests against the released [evaluation](../../server/evidence43.json). The independent Python audit reconstructs the margins, checks identity separation and event timestamps, reconstructs ranks and precision, and resamples issuer histories. Quarterly sensitivity and fixed-model group removals are available in Signals under **Unseen test**.
