# MarginWatch 2
## Which results deserve a closer look, and how much pricing headroom is left?

Open **MarginWatch.html** locally. The standalone copy is named **MarginWatch-2.html**. Both run offline in a modern browser. Only outbound source links require internet. The Indian examples use consolidated quarterly statements. The US replay is a separate historical test. They share a decision process and use different accounting measures.

### Who uses this?

- **Equity research.** An analyst can read only a fraction of the companies in the portfolio before results. Prioritize large potential margin declines, record a shortlist, then inspect what actually happened. Consider management adjustments, contract timing, product mix and one-time charges before revising an estimate.
- **Finance and pricing.** A supplier proposes an increase now. A customer contract only resets next month. Estimate how much profit is at risk and see what price change would restore the original margin. Test smaller exposure if contracts, hedges or inventory protect some of the cost base.
- **Data analysis and data science.** Reconcile the change in rupees and percentage points, examine unreliable source dates and compare rankings under a fixed review workload. A useful model can depend on the number of available reviewers.

The [RBI's September 2026 corporate release](https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64077) reports that manufacturing raw material expense rose 30.4% year over year while sales rose 25.2%. This is evidence of a recurring business question. We have no evidence that a named company uses this prototype or that it saves time in production.

## A three-minute interview demo

1. **India.** Open Apollo Tyres. Read the three dates as a story. Materials rose from ₹46.38 to ₹53.23 per ₹100 of sales year over year. Yet that share had already fallen from ₹55.28 in June. A headline about improving input costs can coexist with a year-over-year margin squeeze. Verify the amounts in the [consolidated statement, page 1](https://corporate.apollotyres.com/content/dam/orbit/apollo-corporate/investors/financial-reporting/financial-results/2026-27/Unaudited%20Financial%20Results%20-%20September%2030%2C%202026.pdf#page=1).
2. **Make a decision.** Assume another 5% increase on the whole materials bill. It adds ₹212.07 crore. A 3% selling price increase from month two recovers ₹159.36 crore, leaving profit ₹52.71 crore lower. Moving the increase to the start of the quarter protects the margin in this scenario. Try reducing exposure to 50%. Ask which customer agreements can actually reset, and what volume would be lost at a higher price.
3. **US.** Use September 2025, Last margin, 20%. Export the shortlist before revealing results. The top entry is Crocs. After revealing, select Inspect costs. The June loss included $737 million of impairment charges in the [Crocs Q2 release](https://investors.crocs.com/news-and-events/press-releases/press-release-details/2025/Crocs-Inc--Reports-Solid-Second-Quarter-2025-Results-Led-By-Both-Brands/default.aspx). [September's 10-Q](https://www.sec.gov/Archives/edgar/data/1334036/000133403625000101/crox-20250930.htm) shows positive operating income. The margin still fell from 25.40% to 20.84% year over year. This counts as a correct alert even though a forecast of another June-sized loss would be badly wrong.
4. **Challenge the method.** Select Missed drops. Then change the budget to 5% and compare all eight quarters. Explain why a team reviewing one in twenty companies might choose a different method from one reviewing one in five. The interactive controls use stored history. They do not retrain on the displayed results.

## India • what changed?

The hand-collected sample contains 12 listed companies in ten descriptive industry groups. The September 2026 statements also show prior September and June comparatives, with Infosys June derived from the half-year less September. These are 36 company-period observations and 12 year-over-year comparisons. The sample was selected for variety and availability. All 12 grew revenue, seven lost margin under this definition and three lost at least two percentage points. Do not generalize those proportions to Indian markets.

| Business question | Examples | Cost line to inspect |
|---|---|---|
| Did direct inputs absorb more of each rupee? | Apollo Tyres, Asian Paints, Berger Paints India, Britannia, Tata Consumer, JSW Steel, Maruti Suzuki, Pidilite, Reliance | Materials consumed |
| Did flying cost more relative to sales? | IndiGo | Aircraft fuel |
| Did staff cost change relative to billing? | Infosys | Employee benefits |
| Did energy take a larger share? | UltraTech Cement | Power and fuel |

The file **data/india.csv** includes each source link, the reporting unit, raw inputs and a company-specific caveat. Five statement links go to company sites and seven to filing archives. Check archive extractions against originals before operational use. The Pidilite source has a misaligned line label. Segment revenue reconciliation and total income less other income agree with the value used. **data/june.csv** uses the same units as the corresponding September entry. INR millions are divided by ten to get crore.

**Our margin proxy** uses operating revenue S and nonfinance expense E = total expenses − finance costs. Profit proxy P = S − E. Margin = 100 × P / S. Other income is excluded. Depreciation, reported inventory changes and any currency losses included in expenses remain. Company-defined EBITDA, segment profitability and net income can differ substantially.

The selected bill B changes the margin by 100 × (B_old / S_old − B_now / S_now) percentage points. Repeat for E − B to calculate the remaining effect. They add to the exact margin change before rounding. To explain the change in profit, first apply the old margin to incremental sales. Then apply each cost share change to current sales. This ordering assigns the interaction to costs. These are accounting contributions. There is no claim that a commodity price caused the change.

**Pricing experiment.** Let C = B × fraction exposed × assumed cost increase. Let f be the fraction of the quarter remaining after a whole-month delay. At a selling price increase p expressed as a fraction, incremental sales H = S × f × p.

| Output | Formula |
|---|---|
| Profit change | H − C |
| New margin | 100 × (P − C + H) / (S + H) |
| Price increase to keep profit flat | 100 × C / (S × f) |
| Price increase to keep margin flat | 100 × C / (E × f) |

If f is zero, the price change cannot recover a positive cost during the quarter. For loss-making firms, preserving a negative margin can deepen the rupee loss. All sliders assume fixed volumes, product mix and other costs, even sales and a full-quarter shock. There is no estimate of customer willingness to pay. Use **Try your figures** for another company with comparable expense disclosures. The in-memory calculation disappears on reload. CSV exports are saved separately by your browser.

## US • can a team find more problems with the same effort?

**Main experiment.** Every June and September during 2022–25, rank eligible companies 30 calendar days before quarter-end. A hit means the subsequently reported quarterly operating income divided by revenue fell by at least two percentage points from a year earlier. Allocate 20% of that quarter's eligible list to review, rounded up, with ties resolved by CIK. Across 8,133 firm-quarters from 1,386 issuers in 58 two-digit SIC groups, 2,695 qualified. The overall prevalence was 33.1%.

| Method | Reviews | Correct | False alerts | Missed | Precision | Recall |
|---|---:|---:|---:|---:|---:|---:|
| Assume latest margin repeats | 1,630 | 1,174 | 456 | 1,521 | 72.0% | 43.6% |
| Repeat latest year-over-year change | 1,630 | 1,066 | 564 | 1,629 | 65.4% | 39.6% |
| Logistic regression | 1,630 | 1,142 | 488 | 1,553 | 70.1% | 42.4% |

The default is the simple rule. A 72% precision rate means about 72 of every 100 alerts were correct. More than half of all qualifying drops were missed. The shortlist is a starting point for constrained research. A team requiring more complete coverage would need a larger review budget or another process.

**Exploratory finding.** At a 5% budget, the classifier caught 323 of 2,695 drops in 410 reviews, compared with 304 for the last-margin rule. Precision was 78.8% versus 74.1%. The model led in six quarters, tied in one and trailed in one. It still caught only 12.0% of all drops. We checked eight budgets on the same test period. This pattern is a hypothesis for future validation. The app shows each method's outcome, leaving the choice to the analyst.

**Data science design.** The research uses the cleaned [OpenFundex data by ttchopper](https://huggingface.co/datasets/ttchopper/openfundex) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), based on [SEC financial statement data](https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets). We combine all four clean files and create a separate chronological split. We derive our own labels, date filters, features, comparisons and ranks. Ticker mappings may reflect later changes. CIK is the primary identifier.

- Of 348,141 input records, use calendar-aligned first, second and third fiscal quarters and remove financial firms and SIC 6000–6799. Targets are second and third quarters, so annual totals never substitute for a quarterly result. Retain the earliest eligible filing per issuer and period in this snapshot.
- Require positive target revenue and operating income available, including losses. Prior quarters 1, 4, 5, 8 and 9 must each be filed by the cutoff, with at least $50 million of quarterly revenue and margins between −50% and 75%. Unusual outcomes remain in the test. The screen flags prior annual swings of at least 15 points for manual review. This heuristic does not alter ranks.
- Train on 13,852 cases from 2012–19 with outcomes filed before 2021. Fit a logistic regression with 12 features, including prior margin gaps, year-over-year changes, revenue size and growth, and seasonal differences. Standardize on training data, clip to ±4 standard deviations and penalize coefficients with an L2 penalty of 5. The intercept is unpenalized. The fitted model, centers and scales are in **results/dated.json**. No price or return labels enter training.
- A separate 45-day cutoff left 8,120 cases with 72.0% precision for the simple rule. Restricting the 30-day test to 496 issuers absent from training gave 74.7% precision for that rule. The 20% budget is recalculated within each subsample.
- **Selection check.** The main replay requires an observed outcome. Rebuilding candidates from prior filings alone gave 8,275 cases, 142 without comparable outcomes. Of 1,658 simple-rule alerts, 1,171 were confirmed and 35 unknown. Assigning every unknown first to a miss and then to a hit bounds precision at 70.6–72.7%. These bounds address missing outcomes in this sample only. They are not statistical confidence intervals.
- **After release.** The US cost breakdown is available in 3,743 cases. Cost of revenue must be positive and sales less that cost must match nonnegative gross profit within 0.01% of sales in both periods. Gross profit must cover operating income. Those checks are separate from the ranking. The remaining effect can include one-time items. Cost classifications vary across issuers.
- Results are retrospective. Cleaned figures can contain revisions, omissions and tagging errors. The main evaluation covers eight calendar dates with repeated companies and correlated shocks. It does not demonstrate statistical significance, trading profits, live alert accuracy or Indian prediction performance.

## Why the India and US claims stay separate

A separate coverage audit of [Fliar Research's Indian sample](https://huggingface.co/datasets/HarshitKZ/india-quarterly-results-2019-2026) found 8,039 rows, 1,633 with positive sales and EBITDA, 689 consolidated rows, and 149 year-over-year pairs across 74 names. Among those 689 rows, 415 had a reported date on or before quarter-end. No complete eight-quarter run survived the accounting filters. This finding concerns that sample only. It does not establish that Indian company histories are unavailable.

An earlier exploratory regression using [Fliar Research's US sample](https://huggingface.co/datasets/HarshitKZ/us-quarterly-earnings-2019-2026) had 1,349 test observations. It found 169 drops against 170 for the last-margin rule in 274 reviews. That study lacked the same filing-date controls and uses a different sample. Its figures are kept separately in **results/benchmarks.csv**. Both Fliar samples are under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). This portfolio package contains derived diagnostics for noncommercial research. Review source permissions before commercial use. No raw Parquet files are distributed.

## Reproduction

The included HTML runs without setup. The source package includes SQL, input CSVs, stored model results, browser logic and tests. In the extracted project folder, use Python 3.11 and a recent Node.js. The following commands build from included results and run the tests.

~~~text
python -m pip install -r requirements.txt
python build.py
python -m unittest -v
node --test app.test.js
~~~

To rerun both studies, use the optional download command after reading the data terms, or place the six named files from **inputs.py** in a folder named **raw**. Verification uses the source snapshot checksums. If a publisher changes the files, select the matching repository revision. The build can still run from the stored results.

~~~text
python inputs.py raw --download
python inputs.py raw
python research.py raw
python dated.py raw
python build.py
python -m unittest -v
node --test app.test.js
~~~

For an additional browser check, run **python browser_check.py check.html** and open **check.html**. A PASS label appears after simulated edits, ranking changes, filters and the US costs dialog. The production dashboard does not run these simulated interactions.

- **bridge.sql** provides unit conversion and both margin and profit reconciliations. **results/india_bridge.csv** contains the outputs.
- **results/dated_metrics.csv**, **by_quarter.csv**, **review_budgets.csv** and **prior_only.csv** record the main study, subgroup results, budget sensitivities and selection check.
- **results/replay.json** stores compact display data. Index 1 means the latest prior quarter, 4 the comparable quarter a year ago, and 5 the comparable period for the latest prior quarter. Values with no suffix refer to the outcome. US sales and cost fields are in USD millions. The browser conceals outcomes until reveal, but the offline file contains all of them.

## How to turn this into a stronger personal project

1. Reproduce one filing and one false alert independently. Keep a dated research note explaining whether you would have spent the review time differently. Show your reasoning in the interview.
2. Freeze both workload thresholds and the eligibility rules before the next untouched test. Save predictions with timestamps and file references. Compare against a human's normal watchlist at the same review capacity. Measure time per correct finding, misses and the cost of false alerts.
3. For India, first build a dated history of at least 12 quarters for a deliberately chosen set of 30–50 nonfinancial companies. Separate consolidated from standalone accounts and preserve revisions. A pilot this size is suited to testing coverage and simple rules. Expand before making broad forecasting claims.
4. A useful generative AI addition would extract unusual charges, input-cost commentary and price reset timing from filings, with a page number and quote for human review. Evaluate each field and unsupported claims on manually checked, unseen reports before automating. The working model here is logistic regression. There is no automated filing reader or live data feed.

**Portfolio positioning.** Lead with MarginWatch for equity research, corporate analytics and finance data science. Lead with LiquidityLens when the interviewer cares about trading and execution. The strongest contribution here is measuring how review capacity changes the model choice and connecting an alert to inspectable costs. The project makes no claim of worldwide novelty.
