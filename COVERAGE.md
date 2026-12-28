# MarginWatch · Evidence review

Use [Earnings → Signals](http://127.0.0.1:4173/#history/signals) to find companies with an unusual reported cost change and verify what management said about the next period.

## A two-minute review

1. Select **Costs up · margins down**. The company reported a margin fall of at least two percentage points and performed worse than its peer median. At least one reported expense rose as a share of sales and its increase exceeded the peer median change by at least one percentage point. The thresholds are screening choices. **Rising costs above peers** removes the margin condition.
2. Open the cost comparison under the company name. Check both the amount per ₹100 of sales and the comparable companies. A drop in sales alone can push the ratio up. Look at both quarterly reports before drawing a conclusion.
3. Open the original call page if available. **Dated figures** narrows the search to speaker-matched passages that mention a number and a period. Check whether the number refers to a past result, a division, the whole group or a future commitment.
4. Use **Evidence CSV** for the current selection. **Saved ranks** exports the original forecast ledger. The original model inputs and the inputs used in its historical evaluation are unchanged. The Rechecked comparison is retrospective. It cannot establish that the model performed better.

## Example from the local archive

[Dr. Reddy’s Laboratories](http://127.0.0.1:4173/#history/signals/500124) reported staff expense of ₹1,611.9 crore against sales of ₹8,697.8 crore for the [September 2026 quarter](https://nsearchives.nseindia.in/corporate/xbrl/INTEGRATED_FILING_INDAS_1744951_23102026064928_WEB.xml). The [September 2025 filing](https://nsearchives.nseindia.in/corporate/xbrl/INTEGRATED_FILING_INDAS_1556724_24102025113222_WEB.xml) showed ₹1,452.1 crore against ₹8,828.3 crore. That is an increase from ₹16.45 to ₹18.53 per ₹100 of sales. Earlier comparisons can use different peer groups as the archive grows. The comparison uses the same quarter a year apart. The trigger for the next results uses a separate December reference.

## Audit on 28 December 2026 at 13:44 IST

| Evidence | Original | Rechecked |
| --- | ---: | ---: |
| Industry | 220 | 578 |
| Commodity reference | 87 | 191 |
| Possible outlook | 53 | 301 |
| Same-sector peer set | 155 | 557 |
| Price window or announcement | 675 | 677 |
| Announcement on its own | 189 | 255 |
| All four groups | 4 | 79 |
| All four with a speaker match | 2 | 60 |

The same 694 firms appear on both sides. Of the four original matches, two survived the tighter checks and 77 new companies qualified. Of the 79 now covered, 34 have a roster match and no indirect proxy. Only 21 also pass the checks for exact identifiers and repeated passages. Two of the 79 have a speaker match plus a number and period in the selected passage. Neither qualifies for the strict four-way screen. A speaker match alone cannot establish that management made a measurable commitment.

The 191 commodity references include 82 indirect comparisons, 107 industry benchmarks and two references to a company's own costs. The cost review compares 557 companies, including 369 without a commodity mapping. The combined cost-and-margin screen flagged 138, including 89 without a mapping. The alert is retrospective and does not imply a future loss.

The transcript queue for this cohort reached zero pending. Of the 694, 182 had no matching call and 211 had no qualifying passage. The 216 available presentations provide a separate avenue for research. Reading presentations and searching additional transcripts for cost references continue in the background. Counts can change. The original saved CSV retained its SHA-256 checksum.

## What happened to the missing data

The original 694-company December 2026 snapshot had 220 usable industry labels. The original lookup missed 358 firms without a matching ticker record and 116 with a different security identifier. Transcript processing was behind the filing index. At capture, 332 companies were awaiting extraction, 303 lacked a matching transcript, six returned no candidate and 53 had a possible outlook. A transcript can exist without an outlook. Price windows were already available for 670 companies. The four-way intersection was constrained by the other sources.

The recheck requires the same report, ticker, security, company, period and cutoff for each row. Source dates must be no later than 9 December 2026, 23:59:59.999 IST for this cohort. The documents were processed later. New notices after that point have their own section. A dated archive can still reflect corrections to metadata. Keep the capture-time data for prospective testing.

### Source and eligibility rules

- **Industry.** Read dated [NSE announcements](https://www.nseindia.com/companies-listing/corporate-filings-announcements) and published equity holdings such as the [Mirae Asset filing](https://nsearchives.nseindia.in/corporate/MIRAEAMC_09112026160545_MonthlyPortfolio31102026.pdf#page=2). Match equity ISINs with valid checksums to a restricted set of industry labels. Retain the source page. Reject conflicting portfolio labels. Recent fund records have a 110-day limit. Existing exchange industry labels have a 370-day limit. A fund's classification can be broad.
- **Issuer changes.** An alternate ISIN needs a single corroborated identifier, the same ticker, normalized company name, equity type and [Indian issuer component](https://nsdl.co.in/downloadables/pdf/3%20Circular%20-%20Annexure%20A.pdf#page=2). This is a heuristic issuer link. It cannot prove security continuity. It is never used to splice price histories or substitute financial statements. Links to the underlying announcement index are shown.
- **Peers.** Use original consolidated reports, the same industry taxonomy and quarter, a matched prior year and at least three other firms with both reports available by the cutoff. Exclude the issuer itself. Prefer exact security matches. More peer reports may become available as the archive fills. Expense comparisons use identical lines in both periods and at least three peers reporting that line. The comparison uses staff, materials, resale purchases, depreciation and other expenses. Show the largest qualifying increase versus peers, otherwise the largest absolute difference. A missing expense is never zero-filled for the comparison. This screen selects the most unusual line by design.
- **Commodities.** Use a [World Bank Pink Sheet](https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Pink-Sheet-December-2026.pdf) no more than 58 days old. The move spans three monthly observations. Supplemental rows require the original document hash. Distinguish a speaker-matched reference to company costs from an industry benchmark and an indirect upstream comparison. Indirect comparisons require at least 15% of sales in reported materials and resale purchases. Companies can have different supplier prices, products, contracts or currencies. No forced mapping for firms such as software providers. The simulator assumes a user-selected unhedged cost share and full cost pass-through into expenses.
- **Outlook.** The worker prioritizes current and captured companies over the general queue. It checks available PDF text, compares stored hashes, finds forward-looking passages and matches speaker names to management titles near the beginning of a call. Automated matches can be wrong. Repeated passages across companies are flagged. Presentation leads are separate and never count as call guidance. Scanned, unusually large or inaccessible documents can need manual review.
- **Between filings.** The fourth group requires a usable price window or a classified notice. A price history alone qualifies. Check notice coverage separately. **Four · strict matches** requires all four groups, a speaker match, no indirect benchmark, no alternate identifiers for the selected evidence or peer labels, and no duplicated call passage. It can still include industry proxies and qualitative language.

## Operations and audit

The existing Docker deployment collects while the service runs. Confirm collection times and failures under **Collection status**. Public source delays, rate limits and outages affect freshness. The worker polls disclosures approximately every five minutes, revisits its evidence snapshot about once a minute, stores progress in SQLite and resumes across restarts. Transcript requests have capped retries with longer waits on rate limits. The first pass is text-based and does not require an AI key. A new installation needs time to collect its own archive. The source bundle excludes the databases, accounts and broker credentials.

With the app running locally and Node 24 installed, run the following from the project directory.

```powershell
npm test
node research/check-coverage.mjs ./var/audits
$env:TEST_URL='http://127.0.0.1:4173'
node tests/signals-browser.mjs
```

The audit checks issuer alignment, unique ranks, dates, peer membership, the cost arithmetic and the evidence intersections. Its CSV provides both filing references, per-company evidence links, missing categories and a review action. Its JSON records gains and losses, overrides, gaps, collection errors and a checksum for the frozen CSV. Keep timestamped copies if you want to compare snapshots over time. The CLI writes to the specified directory. Recurring review runs inside the application.

![Evidence coverage and cost comparison in Signals](docs/coverage.png)
