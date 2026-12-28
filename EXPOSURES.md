# MarginWatch 4.5 · Company disclosures and the cost experiment

## Try it in the app

Open [Earnings → Signals](http://127.0.0.1:4173/#history/signals), keep **Rechecked** selected, and choose **AI cost review**. Select a company to see exact excerpts with the source page and publication time. Choose **Possible input purchases** for the narrower screen. **Annual reports** also shows reports that did not yield a passage. Use **Evidence CSV** to audit a filtered group.

[Welspun Living](http://127.0.0.1:4173/#history/signals/514162) is an example. Its [annual report, page 239](https://nsearchives.nseindia.in/annual_reports/AR_31184_WELSPUNLIV_2025_2026_A_20203839_02092026222736.pdf#page=239) identifies cotton as a main input. The benchmark provides market context. It cannot establish the terms of procurement, local price, quantity, timing, hedge ratio or realised margin impact. A gold loan at another company and supplier names require different interpretation. Read the source before acting on a candidate.

![Company source review](docs/expense-sources.png)

## Coverage and automation

At 18:21 IST on 28 December 2026 the running service had rechecked the same 694 forecast companies. The original snapshot had four all-source matches. The recheck found 89 with all four groups, 63 with a matched speaker and 23 passing the stricter filter. The four groups and their limitations are described in [the coverage guide](COVERAGE.md). These results include ongoing work by the previous collectors. AI passage candidates are kept separate from this count.

The new review had scanned annual reports for 26 companies and earnings calls for 17. These groups may overlap. It retained passages for 19 and highlighted three potential direct input purchases. This is a partial backfill. The larger historical experiment uses a separate data store. The dashboard numbers can change while the collector runs.

The worker reads the [NSE annual report index](https://www.nseindia.com/companies-listing/corporate-filings-annual-reports), checks issuer name, symbol in the filename, publication time, original status and allowed archive URLs, and checks for annual report and financial statement text. Only the newest eligible annual report in 455 days is used. Calls need a matching security identifier, publication between results and the cutoff, and a speaker-to-management name match. PDF reading is bounded to 400 annual pages and 48 call pages. Scanned pages, tables, long documents and text split across columns can defeat extraction. Incomplete PDF files, missing or changed documents and size limits can lead to retry or manual review.

The bundled local MiniLM model ranks exact passages using their similarity to purchasing and sales examples. Rules separately check direction, multiple recognized materials, financing and hedging. Ambiguous text can remain visible as context. Relevance is a similarity difference, without calibrated confidence. The extraction has not had a representative human precision audit. The standard app requires no external AI key. A separate worker collects while the local Docker service runs, saving progress and limited excerpts with source hashes in SQLite. Source downloads can fail or be rate limited. The source code ZIP excludes your account information, local databases and broker credentials.

## Historical results

Use **Unseen test** to switch between **Original test** and **Extra calls · same firms**. The quarterly CSV export follows the active view. The decision is to retain the current scoring model and original forecasts.

The holdout used an independent selection of 90 symbols from the original index. Of 1,420 filing requests, 1,286 statements were accepted and 134 were routed to review, including two repeated 404 responses. Two issuer codes were excluded on overlap checks. Missing originals and changes in identifiers limited eligibility. The study has 77 distinct scored tickers, 643 company-quarter predictions across 11 quarters from March 2024 through September 2026, and 609 observed outcomes. Every method ranks before matching observed outcomes. The sample tests unfamiliar firms during previously represented calendar dates. It cannot measure future performance.

| Review budget | Expense experiment | Signals 4.3 | Last margin | Experiment minus last margin, 95% paired quarter range |
| --- | --- | --- | --- | --- |
| Top 20% | 83 / 124 (66.9%) | 86 / 124 (69.4%) | 83 / 126 (65.9%) | −2.74 to +4.73 percentage points |
| Top 30% | 115 / 185 (62.2%) | 114 / 185 (61.6%) | 117 / 187 (62.6%) | −2.86 to +2.44 percentage points |

Both ranges include zero. At 20% the candidate and baseline caught the same number and had different observed denominators. At 30% the candidate missed two more declines. The experiment failed its [predefined criteria](research/PROTOCOL-45.md). No change was applied to the saved 694-company ledger.

The model retrains at each historical cutoff with only previously released outcomes. It adds changes in expense shares and differences from training companies with a similar prior-year cost mix. This statistical comparison differs from the dashboard's same-industry comparison. A text feature needs 40 prior rows across 12 issuers. The original factor archive had no parsed passages for the held issuers. The language feature qualified on training data but had no text to score on the test rows. Direct input prices did not reach the training minimum in any quarter.

After seeing the first results, the follow-up isolated a copy of the signal database and processed 237 additional call documents. The original parser returned candidates for 222 documents, covering 219 eligible predictions. These are automatically extracted candidates and may include analyst questions or historical statements. The same model and sample were reused. The script checks original quotes, signatures, labels, firm order, budgets, training sizes and baseline metrics. 128 ranks moved. Each review budget swapped one case, leaving candidate hit counts and precision unchanged. Signals 4.3 reached 87 / 124 at 20% and 114 / 185 at 30% with the additional calls. Isolating the new language feature changed two selections at 20% and none at 30% versus the cost-augmented control. There was no gain in hits. This follow-up is exploratory.

Some original filings use shared BSE placeholder identifiers. The sealed cohort builder requires a common ticker and ISIN across its input periods and matched outcome. Shared codes can still suppress otherwise usable histories before that check. The output includes two ELGIRUBCO rows with code 111111. Use ticker and original filing links to audit them. Each scored code in this study maps to one scored ticker.

![Historical comparison](docs/expense-study.png)

## Reproduce

For research only, extract the separate input ZIP into the project directory so the files are under var. Use a fresh working copy with Node 24, install locked dependencies and run the following commands. They use the archived inputs, with no network required after dependencies are installed. They regenerate result files and timestamps. Do not create a new seal for this comparison.

```powershell
npm ci
node research/test45.mjs
node research/followup45.mjs
npm test
```

The initial test validates 19 pinned inputs and code files. The follow-up checks the original signature and unchanged outcomes. For live data, start the Docker app using the README and run `node research/check-coverage.mjs var/audits`. Replaying research has no effect on an existing Docker volume. Historical data quality, availability and archived metadata can differ from what an analyst saw on the original date.
