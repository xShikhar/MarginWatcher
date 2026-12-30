> Archived release notes. See the [current guide](../../README.md) for setup and [current results](../../QUALITY.md) for the latest evaluation.

# MarginWatch 4.2 | Indian earnings review

> Historical release notes. The figures and interface descriptions belong to this release. For the current app, use the [README](../../README.md), [Terminal guide](../TERMINAL.md) and [deployment security guide](../../SECURITY.md).

[Results monitor](http://127.0.0.1:4173/#history/monitor) · [Model evidence](http://127.0.0.1:4173/#history/validation) · [Expanding backtest](http://127.0.0.1:4173/#history/test) · [Alerts](http://127.0.0.1:4173/#alerts)

## What an analyst can use today

An Indian equities team has time to review only a fraction of its coverage before results. MarginWatch records a specific operating margin threshold for each eligible company, shows which source filings establish it and compares the next result with that threshold. A qualifying event is a drop of at least two percentage points against the same quarter one year earlier. The proxy uses operating revenue less expenses plus finance costs, divided by operating revenue. It retains depreciation. Interpret it within the issuer's accounting context.

1. Open [Finolex Industries](http://127.0.0.1:4173/#history/500940). In the December 2026 scenario, a consolidated margin at or below 8.76% triggers review. At unchanged sales of ₹1,093.96 crore, this is about ₹95.83 crore of operating profit. This calculation uses the [September input](https://nsearchives.nseindia.in/corporate/xbrl/INTEGRATED_FILING_INDAS_1750571_30102026103333_WEB.xml) and the [December reference](https://nsearchives.nseindia.in/corporate/xbrl/INTEGRATED_FILING_INDAS_1615860_31012026103222_WEB.xml). Move the slider to see how the rupee threshold moves with sales. The trigger percentage stays fixed.
2. Read the expense breakdown. Against [September 2025](https://nsearchives.nseindia.in/corporate/xbrl/INTEGRATED_FILING_INDAS_1568626_07112025084810_WEB.xml), the September 2026 operating margin decreased by 3.18 points. At the new revenue that accounts for about −₹34.75 crore, offset by +₹28.14 crore from the revenue change at the earlier margin. The combined effect is −₹6.61 crore. This is an accounting decomposition. Reclassifications and changes in the business can affect comparability. Check the original documents.
3. Follow the company and save server monitoring under Alerts. Results monitor has a Following filter. A matching validated BSE consolidated release can appear provisionally. The scorecard uses the original matched NSE filing published after capture. Standalone filings, revisions and mismatched identifiers cannot settle a forecast. If both exchanges have results that differ by over 0.01 percentage point, both sources are available to check.
4. Choose a review budget and select Rankings disagree. In the first 315-company cohort, at 20% there are 63 picks per ranking. A total of 12 names differ, six in each direction. The frozen CSV lets a team defend its choices even if the expanding research archive changes later. Use Model evidence to inspect historical disagreements, false alarms and misses.

## What the model actually demonstrated

The 4.1 classifier estimates event probabilities across the entire universe. Ordering a short list is a different objective, as discussed by [Kar, Narasimhan and Jain](https://proceedings.mlr.press/v37/kar15.html). The flat rule already knows the exact year-ago threshold. It assumes the latest margin persists. On our frozen development set, at the 20% capacity, the two methods agreed on 512 selections. Among their differing 91 selections each, the old classifier caught 35 drops and the flat rule caught 41. At 30%, each caught 41 drops in its own 142 differing selections.

Version 4.2 estimates the predictable part of the next margin movement using recurring seasonal patterns and a robust ridge regression. It scales the remaining gap by typical company volatility. It is an experimental ordering. The existing 4.1 risk percentages remain separate. The comparison uses [rolling forecast origins](https://otexts.com/fpp3/toolbox.html), training only on outcomes released by the scoring date. These references motivate the approach. All the figures below are from the local NSE evaluation.

| Sample | Budget | 4.2 hits / known | Last margin | Difference | Paired 95% range in points |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development | 20% | 353/568 · 62.1% | 341/571 · 59.7% | +2.43 pp | +1.18 to +3.82 |
| Development | 30% | 453/858 · 52.8% | 440/860 · 51.2% | +1.63 pp | +0.48 to +2.94 |
| Unseen issuers | 20% | 96/156 · 61.5% | 96/154 · 62.3% | −0.80 pp | −3.26 to +1.27 |
| Unseen issuers | 30% | 129/235 · 54.9% | 128/235 · 54.5% | +0.43 pp | −1.40 to +2.14 |

**Decision on 27 December 2026**. Both primary budgets failed the preset consistency test. The experimental ranking stays optional. At 20% the same 96 hits occupied 171 allocated slots in each method. Unobserved results explain the different denominators. At 30% one more hit occupied the same 257 slots. The earlier 4.1 model caught 93/156 and 134/237 respectively on those same issuers. No one method dominated.

- The selection included 126 symbols and 1,717 indexed statements. Of 1,585 accepted reports, 78 were excluded from the transfer experiment to avoid identity overlaps. The held-out test had 840 company-quarters, 111 ranked issuers, 106 issuers with at least one observed result, 776 observed outcomes and 215 drops in 11 quarters. At 20% there was one winning quarter, seven ties and three losses. At 30% there were three wins, six ties and two losses.
- At 20% the shortlists had 147 selections in common. The other 24 selections per method captured ten drops each. At 30% there were 237 shared picks. The remaining 20 per ranking yielded five hits for the trial and four for the flat rule.
- Secondary capacities showed 32/39 versus 28/40 at 5% and 56/79 versus 52/78 at 10%. Small samples carry large uncertainty. The primary budgets remain 20% and 30%.
- The paired ranges resample whole quarters. A separate Python sensitivity check resampling whole issuer histories gave −4.91 to +3.22 points at 20% and −2.31 to +2.99 at 30%. No method checks every dependence structure. Calendar periods overlap, reporting gaps may be systematic, and multiple variants were explored on development data.
- The expanding backtest includes newly imported reports, including the held-out records after evaluation. It is useful for monitoring coverage. Use the sealed test for the company comparison. The live ledger records the next time-based test. The initial capture has 315 forecasts for December 2026 and no matched outcomes. The 199 original 4.1 rows were preserved separately.

## Evidence and reproduction

See [the protocol](../../research/PROTOCOL-42.md), [local model and split checksums](../../research/seal42.json) and [complete results](../../server/evidence42.json). This is a timestamped local record. There is no external preregistration. Never retune against the held-out rows and present a repeat as a new test.

With Node 24.14 or newer, Python 3.11+ and dependencies installed, extract the separate research input archive into a **fresh copy** of this repository. Keep the var directory at its root. Run the commands below. The evaluation regenerates the test timestamp and verifies sealed sources and the development input digest. The Python audit independently recomputes margins from financial fields, checks identifiers and time cutoffs, reconstructs ranks and precision and produces the case browser data. Historical CSV digests should match the original results.

    npm ci
    node research/explore42.mjs
    node research/validate42.mjs
    python -B research/audit42.py
    npm test
    npm run build

Use [the setup guide](RELEASE-4.md) for server configuration and broker setup. On this machine, run npm run upstox inside the project and paste the Analytics Token only into the hidden local prompt. The command npm run upstox -- status checks the connection. Filing review works without the broker. The local service uses the existing Compose project marginwatch-app. Run docker compose -p marginwatch-app up --build --detach --wait to start it. New installations build a fresh exchange archive unless you restore your own volume.

## Readiness and a credible pilot

BSE polling defaults to 90 seconds. The NSE collector checks the newest results index roughly every 15 minutes and prioritises fresh filings and the quarters required for current scoring. It requests an early publication after new results. Downloads, exchange availability and validation affect latency. The browser receives events when the server refreshes. The live scorecard and watchlist depend on the running service and persistent storage.

Pitch a research workflow for reviewing Indian results. Demonstrate the exact filing, the threshold in rupees, the expense changes, the logged decision and the eventual outcome. Use a pilot to measure median time from public filing to verified review, false alerts per analyst, missed material drops, coverage and time saved versus the team's existing process. Measure distribution rights, production reliability and commercial demand before claiming investor readiness. No trading returns, users, time savings or guaranteed predictive advantage have been established.
