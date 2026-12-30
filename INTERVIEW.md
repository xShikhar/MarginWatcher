# MarginWatch | Interview guide

**Indian equities · Financial data engineering · Applied machine learning · 4.11 · 30 December 2026**

An analyst covers more companies than they can read in detail before earnings season. MarginWatch helps them choose which companies to investigate, trace the warning back to a filing and check what actually happened after results arrive.

**If you have ten minutes**, practise the pitch, calculate Apollo’s margin by hand, and explain why the two tests in sections 7 and 8 gave different answers. **If you have an hour**, draw the data pipeline, run section 14 and answer section 15 aloud before looking at the answers.

[Project](README.md) · [Audit](QUALITY.md) · [System diagram](docs/ARCHITECTURE.md) · [Result tables](research/results/india-411/) · [Deployment](SECURITY.md)

| Start here | Chapters |
| --- | --- |
| Tell the story | [Pitch and résumé](#1-how-to-present-the-work) · [Apollo and ITC](#2-the-decision-and-the-accounting) |
| Explain the system | [Architecture](#3-how-the-system-fits-together) · [From filing to screen](#4-follow-a-filing-from-source-to-screen) · [Cutoffs](#5-how-to-predict-without-looking-ahead) |
| Defend the results | [24 features and models](#6-what-goes-into-the-model) · [Metrics](#7-how-to-measure-success) · [Results](#8-what-the-experiments-found) · [Challengers](#9-experiments-that-did-not-replace-the-default) |
| Go deeper | [AI](#10-what-the-ai-actually-does) · [Other workflows](#11-other-workflows-and-their-limits) · [Forward test](#12-the-forward-test-and-what-counts-as-proof) · [Deployment](#13-performance-reliability-and-safe-deployment) |
| Practise | [Demo and SQL](#14-demonstrate-and-verify-the-project) · [25 questions](#15-mock-interview) · [Cheat sheet](#16-last-rehearsal) |

## 1. How to present the work

### Thirty seconds

> I built a tool that helps equity analysts decide which earnings reports deserve attention. It reads exchange filings and flags companies at risk of losing at least ₹2 in operating profit per ₹100 of sales year over year. I tested it on 2,334 company-quarter forecasts. The model improved probability estimates against a simple frequency benchmark. When I limited the number of reports an analyst could read, carrying forward the latest margin was just as competitive. I kept that comparison visible.

### Ninety seconds

> Suppose a team covers 100 companies and can investigate 20. I wanted to measure how many large margin declines it would actually find. I started with consolidated filings, checked the dates, identifiers, units and accounting totals, then reconstructed what had been published by each forecast date.
>
> I compared a rule that assumes next quarter looks like this quarter with a model combining regularised logistic regression and small boosted trees. I trained on earlier outcomes available at the time. I tested three groups of companies spanning the same 11 quarters. On the original resolved sample, probability error fell 5.8% against a smoothed frequency benchmark.
>
> Then I checked what an analyst actually gets. After recovering 12 missing outcomes without changing the ranks, the model found 290 declines against 291 for the simple rule at the 20% budget. They tied at 30%. I can defend the data pipeline, the source-linked analysis and the quality of the evaluation. I still need prospective evidence that the ranking saves work or finds more problems.

### Four résumé bullets

Use two or three on a one-page résumé. Choose the first three for data science, or the first, third and fourth for analytics and financial data roles. Only claim work you can demonstrate. Explain any coding assistance honestly.

- Built an Indian earnings review pipeline that validated consolidated exchange filings and evaluated **2,334 company-quarter forecasts across 289 tickers and 11 quarters** using publication-time cutoffs.
- Combined ridge logistic regression and gradient-boosted trees using **24 financial features**, reducing historical Brier loss **5.8%** versus a smoothed frequency benchmark on **2,178 resolved forecasts**.
- Audited **156 missing outcomes**, recovered **12** through accounting reconciliation and source retries, and quantified how unresolved cases could change model comparisons at two review budgets.
- Built a source-linked React and Fastify dashboard with SQLite forecast records and live filing updates, and verified displayed margin calculations against six company examples in automated browser tests.

**The strongest interview story** is the step that changed the recommendation. Investigating rejected statements changed a tie at 20% into a one-hit advantage for the simple rule. Explain why you reported that finding.

## 2. The decision and the accounting

A tyre company can sell more tyres and earn less on every rupee of sales. If costs rise faster than selling prices, revenue growth hides pressure. An equity analyst could read the expenses note, ask about supplier contracts and question an earnings estimate. A research manager could use the same evidence to allocate reading time. These are intended users. Measured analyst time savings and commercial adoption remain unproven.

| Term | Meaning here |
| --- | --- |
| Quarter | A reporting period of roughly three months. September and December refer to period ends. |
| Consolidated | The parent and its consolidated subsidiaries. A standalone parent statement may describe a different business. |
| Revenue from operations | Sales used as the denominator. Other income is excluded. |
| Operating profit proxy | Sales minus total expenses plus finance cost. The add-back removes financing expenses already in the total. Depreciation remains. |
| Margin | Profit proxy divided by sales, multiplied by 100. Read it as rupees kept per ₹100 sold. |
| Percentage point (pp) | A fall from 15% to 12% is 3 points, or a 20% relative decline. This project uses points. |
| Year over year (YoY) | Compare the same quarter one year apart to reduce recurring seasonal differences. |
| Quarter over quarter (QoQ) | Compare adjacent quarters. Useful for recent movement, sensitive to seasonality. |
| Forecast origin | The last reported quarter used to predict the following quarter, called the target. |
| Outcome or label | One means a fall of at least two points. Zero means a smaller fall or improvement. Missing means unresolved. |

~~~text
profit proxy = sales − total expenses + finance cost
margin       = 100 × profit proxy / sales
threshold    = margin in the target quarter one year earlier − 2 points
event        = actual target margin ≤ threshold
~~~

With ₹100 sales and ₹90 total expenses including ₹2 finance, the profit proxy is ₹12 and margin is 12%. Forgetting the add-back gives 10%. Adding other income could let investment income obscure operating performance. This proxy can differ from reported EBIT. EBITDA also removes depreciation and amortisation. Net profit includes financing and tax. Interest-based lenders need a different definition.

**Why two points?** A fixed threshold makes the decision easy to explain and test. It is a design choice. For a 4% margin business, two points halves the margin. For a 40% margin business the proportional impact is much smaller. Pre-specify sector-specific sensitivity checks before looking at fresh outcomes.

### Worked example A — Apollo Tyres

The [source ledger](research/data/india.csv) includes the statement link and unit. These figures are in **₹ million**. Divide by ten to convert to ₹ crore. In a ratio use the same units throughout.

| Input | September 2025 | September 2026 |
| --- | ---: | ---: |
| Sales | 68,310.90 | 79,681.50 |
| Total expenses | 62,947.94 | 75,876.55 |
| Finance costs | 1,010.46 | 942.39 |
| Materials | 31,683.61 | 42,414.23 |
| Profit proxy | 6,373.42 | 4,747.34 |
| Operating margin | 9.33% | 5.96% |
| Materials per ₹100 of sales | ₹46.38 | ₹53.23 |

Sales grew about 16.65%. The latest profit proxy is 79,681.50 − 75,876.55 + 942.39 = 4,747.34. Divide by sales and multiply by 100 to get 5.96%. Subtract 9.33% to get **−3.37 pp**. Materials consumed another **₹6.85 per ₹100**. Remaining costs therefore offset about **₹3.48**. The figures alone cannot identify individual effects of rubber prices, mix, exchange rates and contracts.

Now switch to June 2026 as the base. Materials consumed about ₹55.28 then. September looks better sequentially and worse annually. Always state the comparison period.

### Worked example B — ITC

In the [saved review](docs/home.png), 387 forecasts were pending and 245 met the focused screen. ITC ranked first in that run. Read the [company view](docs/company.png) in three passes.

1. **Reported fact.** September 2026 margin was 16.90%, down 12.59 points from about 29.49% a year earlier. Sales grew 43.9%. Check whether such a large change reflects a comparable business perimeter.
2. **Accounting explanation.** Other expenses rose ₹22.82 per ₹100. Inputs and inventory offset ₹8.17, staff ₹1.61 and depreciation ₹0.44. Rounded components can differ by a hundredth. Read the notes before assigning a cause to a broad expense category.
3. **Forecast.** The target is December 2026. Its comparator is **December 2025 at 29.72%**. The trigger is **27.72%**. The displayed 85.7% is a model risk estimate. A hypothetical 27.72% qualifies and 27.73% does not. Use unrounded values for the actual test. The saved example has no confirmed December result.

**Could an improvement from 16.90% to 25% still trigger an alert?** Yes. That is a sequential recovery and a 4.72-point annual decline. This also explains why the simple rule is competitive.

### Two explanations with different units

A cost bridge explains the change in margin. Each line contributes its old cost per ₹100 minus its new cost per ₹100. A higher cost share hurts margin. Keep a balance for unexplained costs.

A profit bridge explains the rupee change. Let S denote sales and m margin as a decimal. Expand S₁m₁ − S₀m₀ by adding and subtracting S₁m₀.

~~~text
profit change = (S₁ − S₀) × m₀ + S₁ × (m₁ − m₀)
              = sales effect at old margin + margin effect on new sales
~~~

ITC’s displayed effects are about +₹2,745.51 crore and −₹3,851.17 crore, yielding −₹1,105.66 crore in the profit proxy. The identity allocates the interaction to the second term. Changing the order changes the split while leaving the total unchanged.

## 3. How the system fits together

~~~text
NSE index → quarterly XML → identity and accounting checks
                                  ↓
                         SQLite filing history
                                  ↓
                      dated features → scores → saved ranks
                                                      ↓
BSE results and notices → alert queue          matched outcomes
                    ↓                                 ↓
              browser refresh                  budget evaluation

Reports and calls → local passage search → source excerpts
Private price feed → optional market display
Indian examples → cost and pricing scenarios
US historical statements → independent replay
~~~

**NSE** and **BSE** are the two Indian exchanges used here. **XBRL** is a structured financial report. Each number has a tag, period, context and unit. **XML** is its underlying document format. A ticker is a symbol, a BSE code is an exchange identifier and an ISIN identifies a security. Identifiers can change. No single value guarantees a comparable business.

| Component | What it does | Reason and cost |
| --- | --- | --- |
| React, TypeScript, Vite | Build the browser interface and split work by screen. | Shared components and typed responses. TypeScript cannot validate an external document at runtime. |
| Node.js 24 and Fastify | Serve the site, JSON, CSV and events. | One runtime handles network requests and the web model. Heavy synchronous work can block the event loop. |
| Worker threads | Run archive, document and model work away from requests. | Protect interactivity at the cost of memory and messaging overhead. |
| SQLite on persistent storage | Keep jobs, documents, ranks, outcomes and alerts across restarts. | Local transactions and unique keys simplify recovery. The active service supports one replica. |
| Python and JavaScript | Run studies and independent calculations. | Python supports historical analysis. The active scorer runs alongside the web service without a second model serving process. |
| Server-sent events (SSE) | Send changes down an open HTTP response. | The browser mainly listens. Normal requests fetch current data and submit edits. Reconnects still need reconciliation. |
| WebSocket and Protobuf | Receive optional personal prices and update subscriptions. | A two-way binary feed suits changing symbols. It has separate access and freshness constraints. |
| ONNX Runtime | Run a packaged text encoder locally. | Avoid a hosted text-generation call. Inference still consumes memory and can retrieve unrelated passages. |

The first deployment is a small analyst workspace. More services would add coordination costs. If traffic grows, measure contention first. Move collectors behind leased jobs, introduce a shared transactional store such as PostgreSQL, isolate CPU-heavy inference, and distribute notifications to stateless replicas. Repeated ingestion must stay safe.

**Code route** — [entry](server/main.mjs) → [API](server/api.mjs) → [live services](server/live.mjs) → [archive](server/panel.mjs) → [client](src/main.tsx) → [review](src/Home.tsx) → [company](src/History.tsx) → [outcomes](src/ResultsMonitor.tsx).

## 4. Follow a filing from source to screen

1. **Find the document.** [NSE discovery](server/nse.mjs) handles different index layouts. The default history covers 28 quarterly periods, configurable from 6 to 40. Recent periods are revisited more often. [BSE collection](server/collector.mjs) checks announcements and results independently on a default 90-second interval while running. This is polling. Exchange delays, network failures and a stopped computer all delay discovery.
2. **Record work.** Durable jobs and source keys prevent routine retries from creating multiple copies of one event. A changed filing can be a revision. Preserve it for inspection. Keep failure status and attempts so one bad document does not invalidate the whole archive.
3. **Validate the source.** [The parser](server/exchange.mjs) restricts document URLs, rejects unsafe XML declarations and checks the issuer, period, basis and monetary facts. A tag can be correct while its value belongs to another segment or year.
4. **Choose the context.** Select a comparable quarterly duration, generally 85–99 days, with the expected period end. Exclude unsuitable segment and scenario contexts. The narrow OneD exception relies on consistent, explicitly mapped NSE identity. Reject ambiguity. A half-year cumulative figure could otherwise look like a sudden doubling of sales.
5. **Normalise amounts.** Require supported INR units and scale. Divide rupees by 10,000,000 for crore. A common unit error might leave a ratio unchanged while breaking a ₹500 crore size filter.
6. **Balance the statement.** Sales plus other income should equal total income. Total income less expenses should reconcile to profit before exceptional items and tax. The tolerance is the larger of ₹0.001 crore and 0.01% of sales. Require positive sales. Hold inconsistent statements for review.
7. **Protect identity.** [Panel checks](server/quality.mjs) quarantine placeholder codes and conflicting original identities within a code and period. An older filing missing an identifier requires supporting exchange metadata. Similar tickers alone cannot establish continuity through a restructuring.
8. **Update the analyst.** Store the accepted report and source link. The model uses the first eligible consolidated original for each period. The reporting view can show later changes. A BSE notice may appear before a comparable outcome is confirmed. An event prompts connected browsers to refresh the affected view.

### A data quality bug worth explaining

An earlier filter treated every negative finance cost as impossible. A company can report a finance credit. Taking its absolute value would also be wrong. The revised logic preserves the sign and requires an independent check.

~~~text
materials + purchases + inventory change + staff
+ finance + depreciation + other expenses ≈ total expenses
~~~

All seven values must be present and total expenses must be nonnegative. Both the size of the credit and the expense total constrain the tolerance. See [checkFinance](server/quality.mjs). The model's finance-ratio feature still has a zero lower bound. The signed finance number continues to affect the margin itself.

The audit revisited 11 exchange index periods and retrieved 161 of 162 XML candidates. Candidate documents and missing forecasts have different counts. Eleven signed statements passed the checks. A further quarterly original was recovered on retry. This restored 12 labels including six declines. **The original scores and ranks stayed fixed.** The controlled retry avoids rewriting ready historical statements.

### Keep the populations separate

| Population | Size | Valid interpretation |
| --- | ---: | --- |
| Selected Indian examples | 12 companies, 36 period observations | Trace accounting in the shipped demo. Selection was deliberate. |
| Home screenshot | 387 pending, 245 focused | One local replay. A fresh archive can be empty. |
| Document coverage study | 694 companies | Measure availability of four supporting sources. |
| Historical transfer study | 289 tickers, 2,334 forecasts | Test methods on held-out companies at dated cutoffs. |
| Frozen December cohort | 199 forecasts | Follow one saved group into a later outcome window. |
| US study | 8,133 forecasts | A separate market, accounting measure and time protocol. |

## 5. How to predict without looking ahead

Think of an exam taken on 9 December. A filing published on 12 December might describe September accurately. It still arrived too late to be an input for that exam.

| Clock | Example | Why it matters |
| --- | --- | --- |
| Period end | 30 September 2026 | Identifies the business period. |
| Publication | When the exchange released the report | Determines historical eligibility. |
| Receipt or capture | When this installation actually received data or saved a ranking | A backfill using publication dates cannot fully recreate what was received live. |

The model uses the end of the **70th day after the origin quarter**, in India time. For September 2026 this is 9 December at 23:59:59.999 IST. The next quarter ends 31 December. Waiting improves coverage and reduces advance warning. The 70 days are a research convention. A common cutoff keeps the timing comparable across companies.

| Offset | Example | Role |
| --- | --- | --- |
| t−4 | September 2025 | Required. Prior year of the latest reported quarter. |
| t−3 | December 2025 | Required. The target’s annual comparator. Subtract two points for the trigger. |
| t−2 | March 2026 | Optional history for trends and comparisons. |
| t−1 | June 2026 | Required. Previous report for sequential change. |
| t | September 2026 | Required. Latest origin report. |
| t+1 | December 2026 | Future quarter. Use only for the outcome after publication. |

**Why t−3?** The target is t+1. Its annual comparator is four quarters earlier. So (t+1)−4 = t−3. This is an easy one-quarter error to make.

### Expanding-window evaluation

~~~text
for each forecast cutoff in order
    build inputs using eligible original reports published by the cutoff
    select earlier training origins whose outcome was already published
    fit transformations and models on those rows only
    score every eligible test company and freeze its rank
    take the top k before inspecting which outcomes are missing
    compare with later reports for the same security and target
~~~

An earlier forecast can still have an unpublished outcome. The training filter requires both an earlier origin cutoff and a label publication time at or before the current cutoff. [The implementation](server/indian-model.mjs) caches fitted outputs under a signature of inputs and training labels. A changed batch invalidates the cached fit. Outcome joining remains separate.

**Two different tests.** Walking forward tests time order. Holding companies out of training tests transfer to unfamiliar issuers. The historical experiments combine both within their respective development and evaluation panels. The regular application can learn from earlier observations of the same issuer. The three transfer panels share economic shocks across 11 dates. Calling them 33 independent quarters would overstate the evidence.

**Remaining risks.** Old filings can disappear from an archive. Available companies may overrepresent survivors. Corporate actions can defeat matching. A backfilled index can differ from the one visible originally. Looking at historical results influences later design choices. Only a prospectively frozen test with new outcomes can address the last concern directly.

## 6. What goes into the model

The Indian default is a supervised binary classifier. Each example is one issuer at one origin. Its input is a vector of financial numbers. Its outcome is one or zero when available. The model estimates the probability of the event. The review queue sorts by that estimate. Both fitted components use 24 inputs. The original six-input logistic regression remains a comparator.

### All 24 inputs

Let C be the latest margin, Q the preceding margin, A the margin four quarters back, S the target's prior-year comparator and T = S − 2. Use percentage points for margins. The history holds up to 13 quarterly positions for the research methods. The main robust statistics use up to nine, t through t−8.

| # | Input | Calculation and purpose |
| ---: | --- | --- |
| 1 | Operating margin | C clipped to −50 through 80. Current profitability. |
| 2 | Quarterly change | C − Q, capped at ±40. Recent movement. |
| 3 | Annual change | C − A, capped at ±40. Change against the same season. |
| 4 | Seasonal gap | C − S, capped at ±40. Difference from the comparison base. |
| 5 | Sales growth | Natural log of sales now divided by sales one year ago, capped at ±1. Log ratios handle proportional changes more symmetrically. |
| 6 | Finance burden | 100 × finance / sales, limited to 0–50. A possible financial pressure indicator. |
| 7 | Distance to trigger | (T − C) / spread. Positive means carrying C forward would cross the trigger. |
| 8 | Recent trend versus trigger | Replace C in feature 7 with the mean of up to three recent margins. Smooths one noisy quarter. |
| 9 | Typical margin versus trigger | Replace C with the median. Checks how demanding this target is for a normal quarter. |
| 10 | Margin variability | Natural log of spread. A three-point move has different meaning in a volatile firm. |
| 11 | Scaled annual pressure | (A − C) / spread. Larger means greater annual deterioration. |
| 12 | Prior annual pressure | Mean scaled deterioration across available annual pairs ending at t−1 through t−4. |
| 13 | Seasonal adjustment | Scale the move from t−4 to t−3, adding the prior year’s equivalent move if available. Checks repeated seasonal recovery. |
| 14 | Two-year seasonal gap | (S − margin at t−7) / spread when available. Checks the previous annual change in the comparison quarter. |
| 15 | Staff share | Staff costs per ₹100 of sales, capped at 0–100. |
| 16 | Input share | Materials, purchases and signed inventory change per ₹100, capped at −10 through 130. |
| 17 | Change in staff share | Current share less annual comparator, capped at ±20. |
| 18 | Change in input share | Current share less annual comparator, capped at ±30. |
| 19 | Sales momentum | Latest annual log sales growth less the previous quarter’s annual log growth. |
| 20 | Depreciation share | Depreciation per ₹100, capped at 0–50. |
| 21 | Prior compression rate | Fraction of up to four earlier annual pairs showing a two-point decline. Defaults to 0.5 without pairs. |
| 22 | Sales scale | Natural log of sales. Limits the influence of very large amounts. |
| 23 | Previous quarter versus trigger | (T − Q) / spread. Checks whether pressure was already present. |
| 24 | Prior seasonal spike | S minus the average of its two neighbours, divided by spread. Flags an unusual comparison base. |

**Robust scaling.** Compute the median margin. Take the median of the absolute differences from that median, called MAD. Spread = 1 + 1.4826 × MAD. For margins 8, 9, 10, 11 and 50, the median is 10 and MAD is 1. Spread is 2.4826. The unusual 50 has limited influence. Adding one prevents division by zero and excessive amplification. Many scaled differences are clipped at ±5.

**Missing values.** Missing required quarters exclude the example. Secondary comparisons use available pairs, neutral changes or explicit fallbacks. A missing expense line can contribute zero to a share. Feature 24 substitutes A for a missing t−2 neighbour. These decisions retain coverage but can confuse undisclosed amounts with true zeros. A useful sensitivity check would test complete cases and explicit missingness indicators on the same dates. No future quarter fills earlier history.

Read [cohort construction](server/indian-model.mjs) and [feature definitions](server/ensemble.mjs) together. Understand the signs before memorising the names.

### Component A — ridge logistic regression

Each input can add or subtract evidence. A weighted sum ranges over all real numbers. The sigmoid converts it into a number between zero and one.

~~~text
zⱼ = clip((xⱼ − training meanⱼ) / training standard deviationⱼ, −4, 4)
score = intercept + sum(weightⱼ × zⱼ)
p = 1 / (1 + exp(−score))
loss = average binary log loss + (λ/2) × sum(weightⱼ²)
~~~

Log loss for an event is −log(p) and for a non-event −log(1−p). A confidently wrong answer is costly. The ridge term discourages large coefficients on correlated inputs. The intercept is unpenalised. Initial log odds come from training prevalence. A constant feature gets a scale denominator of one.

For each of 90 full-batch steps, average (p − y) × z across training rows, add λ times the weight and move in the opposite direction. The 24-feature fit uses step size 0.18 and λ = 0.04. The legacy six-feature fit uses 0.45 and 0.08. Training requires at least 40 rows and both classes. These choices control complexity. They have no guarantee of optimality.

A constant linear effect on log odds can miss interactions. High input intensity, for example, might be particularly concerning when sales are also slowing.

### Component B — small boosted decision trees

A decision tree asks threshold questions and ends at a leaf. Boosting fits a sequence of small trees to correct remaining errors. A random forest averages separately grown trees.

1. Start with the training event rate in log odds. Prepare up to 15 quantile split points per input on the training data. This limits repeated sorting.
2. For each example compute the remaining error g = y − p and local curvature h = p(1−p). Sum these into G and H in each candidate group.
3. Evaluate a split using the two child values of G²/(H+3) less the parent value. Require gain above 0.25 and at least the larger of 12 rows and 1.7% of training rows rounded up per leaf.
4. At a leaf add 0.12 × clip(G/(H+3), −2, 2) to the current log odds. Regularisation, clipping and small steps limit extreme corrections.
5. Repeat for 36 trees. With depth two each tree can have at most four leaves.

These updates are implemented in JavaScript. Calling this a trained XGBoost package model would be inaccurate. An independent validation could compare a reference implementation under identical splits.

### Combining the two

Convert the linear probability to log odds, average it with the tree model’s raw log odds, then apply the sigmoid. A probability of 0.60 gives log odds about 0.405 and 0.80 gives 1.386. The mean is 0.896, giving approximately **0.710**. A direct average of probabilities gives 0.700.

Equal weights avoid an extra fitting stage. They cannot guarantee better ranking or calibration. Displayed model effects combine standardised linear contributions with changes along tree paths. These are approximate explanations of the score. They are neither causal effects nor SHAP values. The accounting bridge is an exact identity subject to rounding.

## 7. How to measure success

### Question A — are the probability estimates useful?

The **Brier score** averages squared differences between predicted probabilities and observed zeros or ones. Smaller is better. A probability of 0.8 costs 0.04 if the event occurs and 0.64 otherwise. It evaluates every resolved observation and is sensitive to calibration and separation.

The probability benchmark is a **smoothed frequency model**. Group the seasonal gap C − S in two-point bins using floor(gap / 2), clipped between −5 and 5. Estimate risk as (events in the bin + 10 × overall training event rate) / (bin count + 10). With four events among ten peers and a 30% training rate, the estimate is 7/20 = 35%. Smoothing limits noisy estimates in sparse bins.

| Original evaluation on 2,178 resolved outcomes | Brier loss |
| --- | ---: |
| Training event rate | 0.221605 |
| Legacy six-feature logistic model | 0.193535 |
| Six-feature ensemble | 0.177715 |
| Smoothed one-variable frequency estimate | 0.177584 |
| Recalibrated full ensemble | 0.168244 |
| Full 24-feature ensemble | **0.167245** |

Relative loss reduction = (0.1775838 − 0.167245) / 0.1775838 ≈ **5.82%**. The full model had lower Brier loss than the frequency estimate in 10 of 11 pooled calendar quarters. These figures use the original **692 events among 2,178 resolved forecasts** with 156 unknowns. A 5.8% relative error reduction does not mean a 5.8 percentage point accuracy increase.

**Calibration asks whether predicted frequencies materialise.** In the highest band the mean estimate was 87.25%. Only 86 of 110 known cases, or 78.18%, were events. Another 16 were unresolved. The lowest band averaged 8.84% predicted versus 12.84% observed among 1,106 known cases. Treat any individual estimate cautiously. A fitted log-odds recalibration using earlier development predictions made pooled loss slightly worse and was kept out of the default.

### Question B — which shortlist catches more declines?

The ranking comparator is **carry-forward**. Assume next margin equals C. Rank by S − C, largest expected deterioration first. Subtracting a fixed 2 from every score preserves the order. A second rule repeats the latest annual deterioration A − C. The legacy logistic model gives a further comparison.

For each panel and target separately take k = ceiling(eligible companies × review fraction). For 104 firms at 20%, k is 21. Break ties by code. Select before checking labels. A missing outcome still consumes a slot. Promoting the next known case in hindsight would make the test easier than real use.

| Metric | Calculation | Interpretation |
| --- | --- | --- |
| Observed precision at k | Confirmed hits / selected with known outcomes | Among reviews that can be graded, how often were we right? |
| Confirmed hits per slot | Confirmed hits / all slots | What did the fixed workload produce so far? |
| Observed recall at k | Confirmed hits / all known events | How many known declines did we catch? |
| Lift | Observed precision / observed overall event rate | How concentrated were events compared with the known sample? |

**Why accuracy can mislead.** In the original sample, always predicting no decline would classify 1,486 of 2,178 correctly, about 68.2%, while finding zero events. ROC AUC examines ranking across many cutoffs. A precision-recall curve is helpful for studying rare events. Neither alone tells a team what happens when it can read exactly 20 reports.

## 8. What the experiments found

The panels labelled 42, 43 and 45 contain 111, 101 and 77 tickers and 840, 851 and 643 forecasts respectively. They cover March 2024 through September 2026. Those labels identify archive groups. The pooled comparison replays the default method with its corresponding development fold. The separate challengers have their own protocols.

| Budget | Slots | Original hits, model / rule | Reconciled model | Reconciled rule | Adaptive blend hits |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20% | 478 | 287 / 287 | 290 / 447 known | 291 / 446 known | 293 |
| 30% | 714 | 402 / 402 | 406 / 671 known | 406 / 671 known | 403 |

**At 20%**, model precision is 64.88% and rule precision is 65.25%. The model has 31 selected unknowns and the rule 32. Confirmed model hits per allocated slot are 290/478 = 60.67%. Observed recall is 290/698 = 41.55%. **At 30%**, observed precision is 60.51% for both. Rounding up separately in each period and group produces 478 and 714 total slots.

**How can probabilities improve while the shortlist stays flat?** Moving a wrongly confident forecast from 0.99 to 0.75 can reduce squared error even if it stays in the first 20. Improving estimates below the cutoff may never change a selection. The probability and ranking benchmarks also differ. Originally 392 of 478 selections overlapped. Each method found 42 events among its 86 unique picks. Shared names cannot produce a difference in hits.

### What missing outcomes could change

After recovery there were **2,190 known forecasts, 698 events and 144 unknowns**. The unknowns comprised 45 ambiguous or unavailable originals, 45 changed ISINs, 33 unsuitable quarterly reports, 10 incomplete statements, six conflicting identifiers, two origin or reference issues, two target issues and one missing XML. They may differ systematically from the observed companies.

Remove shared selections because their outcomes cancel. For a pessimistic bound, give every unresolved rule-only pick an event and every unresolved model-only pick a non-event. Reverse this for the optimistic bound.

- **20%** — model minus rule could range from **−7 to +4 hits**.
- **30%** — the range is **−6 to +6 hits**.

These bounds describe possible resolutions of missing cases. They carry no probability or confidence level. Both include zero. The separate [evaluation code](server/review-budget.mjs) resamples whole paired quarters 1,200 times when at least eight usable periods exist. Keeping both methods and companies in a quarter together reflects shared shocks better than sampling individual rows independently. Few dates and dependence across adjacent quarters still limit inference.

**Decision.** Carry-forward is defensible for a team that only needs a simple reading list. Use the richer score for investigation with calibration caveats. The evidence cannot establish consistent ranking superiority or a financial return.

[Original selections](research/results/india-411/ranking.csv) · [Updated selections](research/results/india-411/review-budgets.csv) · [Probability losses](research/results/india-411/probabilities.csv) · [Calibration](research/results/india-411/calibration.csv)

## 9. Experiments that did not replace the default

| Experiment | Question and method | Interview takeaway |
| --- | --- | --- |
| [Seasonal adjustment, 4.2](server/challenger.mjs) | Could a seasonal recovery explain a low margin? Subtract half a repeated seasonal movement and a quarter of a predicted change from the trigger gap. Divide by one plus median absolute quarterly movement. | Robust regression downweights large errors using Huber-style weights and a ridge penalty. The output is a ranking score with no direct probability interpretation. |
| [External signals, 4.3](server/rank43.mjs) | Add bounded corrections to a transformed seasonal rank score. The inverse hyperbolic sine compresses extremes while preserving sign. Regularised fitting needs at least 80 earlier out-of-fold examples. | Out-of-fold means the underlying model did not train on that example. Supplementary signals have uneven coverage. |
| [Cost and language, 4.5](research/model45.mjs) | Compare similar cost structures, allow for inventory and input pressure, and test language features subject to coverage requirements. | Of 643 forecasts for 77 unfamiliar tickers, 609 had outcomes. Precision was 66.9% vs 65.9% for carry-forward at 20% and 62.2% vs 62.6% at 30%. Both difference intervals included zero. |
| [Additional calls](research/followup45.mjs) | Review 237 more call documents. Candidates covered 219 eligible forecasts in the existing test. | 128 ranks changed. The candidate gained no hits at either main budget. Rank movement alone creates no buyer benefit. |
| [Adaptive blend](research/rank-check.mjs) | Combine model and rule ranks using weights of 0, 0.25, 0.5, 0.75 or 1. Choose on prior mature development data giving both budgets equal importance. Favour the rule on ties. | The blend found 293 vs 291 rule hits at 20% and 403 vs 406 at 30%. It failed the joint criterion. |

The default earnings model still uses the 24 financial features. The cost experiment on panel 45 alone and the pooled three-panel evaluation have different denominators.

### The four supporting signals

- **Commodity prices.** [World Bank price sheets](server/pink.mjs) are mapped to plausible industry inputs. The research uses a publication buffer and excludes stale sheets. A raw material may be contracted months ahead, hedged, imported or substituted. A broad price movement cannot identify a firm’s realised bill.
- **Management guidance.** [Document processing](server/guidance.mjs) identifies candidate statements. A forward-looking phrase might be a question, a divisional target or an old number. Check the speaker, period, unit, scope and original page.
- **Sector cost pressure.** [Industry mapping](server/industry.mjs) supports peer comparisons. Use comparable reports available at the cutoff. Broad sectors group different businesses. A change in the reporting mix alone can change a sector summary.
- **Developments between filings.** [Market observations](server/market-signal.mjs) and dated disclosures provide context. A fresh announcement may matter today while remaining ineligible for an earlier ranking. A price reaction alone cannot identify its cause.

In a fixed group of 694 companies, rechecking raised four-source coverage from **4 to 106**, about 0.6% to 15.3%. Only 74 of those had a matched speaker as well. Earlier notes show intermediate counts as downloads continued. A rechecked document may have been unavailable when the original rank was produced. Coverage measures how often material was found. It cannot establish predictive value.

See the [coverage audit](docs/COVERAGE.md), [cost study](docs/EXPOSURES.md) and [4.2](research/PROTOCOL-42.md), [4.3](research/PROTOCOL-43.md) and [4.5](research/PROTOCOL-45.md) protocols.

## 10. What the AI actually does

Two different machine learning tasks are involved. A supervised model estimates a financial event. A separate pretrained text encoder finds passages for investigation. The passage engine does not create financial forecasts or invent management quotations.

Suppose the analyst asks about higher material costs. A filing might instead say raw input prices rose. The search should return an actual passage and its source, or decline to return a candidate. The reader still checks who said it and which period it concerns.

1. [PDF extraction](server/brain.mjs) uses PDF.js with bounded workloads. The general path examines up to 40 pages and retains at most 100 candidate passages per document. The specialised annual-report and call paths have different limits. Scans, page layouts and tables can lose or scramble text.
2. [Candidate selection](server/analyst.mjs) narrows the search to company documents. Word overlap prioritises up to 28 passages. This reduces computation but can discard a good paraphrase before semantic ranking.
3. A quantised [MiniLM encoder](model/NOTICE.md) runs locally in ONNX Runtime. Tokenise text and limit it to 144 tokens. Pool token representations and divide by vector length to obtain a unit vector of 384 numbers. This uses a pretrained model. Training a foundation model was outside the project.
4. Compare query and passage by dot product. For unit vectors this equals cosine similarity. It measures representation similarity and cannot verify truth. The score threshold is greater than 0.27.
5. [Citation checks](server/citation.mjs) reject questions and certain speaker labels. Meaningful query terms or accepted financial aliases must appear in the visible 36-word excerpt. Keep up to two qualifying results. If evidence is inadequate, abstain.

### Why lower answer coverage can be preferable

An offline substitute corpus contained 407 passages from 150 transcripts across 30 symbols. Two unsupported location-question templates helped develop the filter. Originally 37 of 60 unsupported controls returned a passage. The revised filter returned zero. Ordinary questions returning a passage fell from 119/120 to 47/120. A stricter version returned only 20/120.

An always-refuse system would also pass the controls. The 47 ordinary returns have not all been judged correct. This test cannot establish zero hallucination or general accuracy. The next valid step is independent grading of 149 unique top-result pairs and evaluation on a fresh question set. Grade issuer, speaker, period, support and whether refusal was appropriate. Report supported precision among returns, coverage on answerable questions and false returns on unanswerable questions.

## 11. Other workflows and their limits

### Pricing and cost simulation

[The calculator](src/finance.ts) is deterministic. Suppose sales are ₹100, operating costs ₹80 and materials ₹40. A 10% shock with half the line exposed costs ₹2. A 3% price increase starting one month into a quarter applies for two thirds of it. Revenue rises by ₹2 at fixed volume. Profit stays ₹20, yet margin falls from 20% to 20/102 = **19.61%**.

To preserve profit, the required sticker price change is 2 / (100 × 2/3) = 3%. To preserve margin it is 2 / (80 × 2/3) = **3.75%**. If a price change takes effect after the quarter, there is no in-quarter solution for a positive shock. Timing, volume, discounts, inventory, mix and competitor responses are assumptions. This is sensitivity analysis.

### US research replay

[The Python study](research/dated.py) uses OpenFundex derived from SEC statements. It evaluates quarterly operating income divided by revenue for eligible nonfinancial companies. Training uses 13,852 observations from 2012–2019 with outcomes filed before 2021. It uses 12 inputs, training-only scaling, clipping and L2-penalised logistic regression. Each June and September in 2022–2025 is ranked 30 calendar days before quarter-end. A CIK identifies a US issuer.

The 8,133 test observations cover 1,386 issuers over eight dates. At the 20% budget, carry-forward found 1,174 events in 1,630 reviews (72.0%) against 1,142 (70.1%) for logistic regression. Different markets, definitions and forecast dates make pooling with the Indian test inappropriate. The browser replays stored ranks. [Research notes](research/README.md) provide the eligibility rules and sensitivity checks.

### Daily prices, terminal and alerts

Daily market views use closing files. The optional private terminal maps codes to securities and receives an authorised V3 stream. One connection changes subscriptions as the focus changes. The implementation caps equity subscriptions at 300, adds up to five indices and reserves richer data for up to four recently focused equities. See [streaming code](server/stream.mjs) and [terminal notes](docs/TERMINAL.md).

The server evaluates eligible price alerts before grouping display updates into roughly 150 ms batches. A congested client can miss intermediate visual updates and fetch current state again. A timestamped trade, a minute candle and yesterday’s close answer different questions. Outside the normal weekday session, valid authorisation can remain on standby. Stale prices need visible timestamps. The terminal places no orders.

Watchlists, alert thresholds and disclosures support monitoring. Browser holdings and manual scenarios have different lifetimes from server-saved monitoring rules. The private credential stays outside Git. Personal market data is disabled for shared or authenticated configurations covered by this release.

## 12. The forward test and what counts as proof

The review screen is a changing list. [The forward ledger](server/forward.mjs) saves a separate dated cohort. It requires at least 40 unique pending companies with a common cutoff and target, finite thresholds and probabilities, eligible original sources and a capture inside the allowed window. Only one default run is allowed per target. The default model lineage is labelled 4.1 in this table. The application release is 4.11. The separate 4.2 challenger has its own ledger.

Each saved row includes identity, source, annual reference, threshold, risk, training size and ranks. A subsequent outcome needs the same security and ticker, correct quarter and qualifying publication after capture. A unique target and code keep an ordinary rerun from changing the answer. New outcomes include collection time. The operational screen may eventually show results too late for the fixed research window.

The two local December copies contain **the same 199 forecasts**, captured 27 December 2026. Count them once. No performance verdict is available in this release. The input cutoff was 9 December. Capture was later. A digest made afterwards checks consistency but cannot independently prove what existed on 9 December. An offline copy also cannot collect future results.

The fixed readout starts **12 March 2027 at 00:00 IST**, after day 70 following 31 December. Missing or late receipts stay unresolved in this evaluation. Keep the collector active on the matching database. Before starting another untouched comparison, independently timestamp the universe, code, data hashes, cutoffs, primary budgets and decision rule. Multiple new periods and uncertainty across time are essential. A proposed buyer threshold is two extra declines per 100 slots at both budgets with positive simultaneous lower bounds. It remains unproven.

## 13. Performance, reliability and safe deployment

Loading history, parsing JSON, rendering charts and starting a model at once compete for CPU and memory. Break a delay into server computation, transfer, parsing, rendering and time to the first useful action. Process memory includes workers, native libraries, model weights, database pages and buffers beyond the JavaScript heap.

- [Home projections](server/briefing.mjs) send the fields required for review. Home and search can reuse a snapshot. On persistent storage a dated projection can bridge a restart for up to 36 hours. A completed empty archive takes precedence. A fresh install cannot display the owner’s list.
- The small-screen queue prioritises the review task. The detailed company view retains the chart. Review, Companies and Outcomes form the daily path. Secondary tools are under More.
- [The inference queue](server/inference.mjs) limits concurrent work. The text worker uses a bounded embedding cache. Workers protect the request loop but consume memory.
- [Terminal rendering](docs/BACKEND.md) updates the active candle incrementally and loads nearby issuer marks. A missing logo falls back to initials. Slow requests can first show a labelled daily preview.
- Measure cold load, repeat navigation, response size, process memory, event-loop delay and latency percentiles under controlled conditions. A short local session cannot establish production service guarantees.

| Failure | Expected response |
| --- | --- |
| Exchange timeout | Keep dated valid records, inspect retries, age and source status. App health alone cannot establish data freshness. |
| Duplicate or corrected filing | Suppress duplicate delivery, retain revision information and inspect the original used in the forecast. |
| Wrong unit, ambiguous identity or inconsistent totals | Hold for review. Track the reason by period and issuer. |
| Empty installation | Open a shipped example. Check archive progress before expecting a live list. |
| Browser disconnect | Reconnect the stream and fetch durable state. Intermediate events can be missed. |
| Invalid personal authorisation | Check local status and use labelled daily data. Keep secrets out of screenshots, logs and Git. |
| Data drift | Track event rates, coverage, inputs, missingness, calibration and paired quarterly differences by sector. Test changes prospectively. |

[Compose](compose.yaml) binds to 127.0.0.1, uses a read-only container filesystem with a writable volume, drops capabilities and sets a process limit. SQLite write-ahead logging lets readers generally proceed while a writer appends changes. There is still one writer at a time. Keep transactions short and use a consistent backup that includes pending writes. Test restoration.

[Deployment controls](SECURITY.md) cover authentication, session revocation, origins, proxy configuration and secrets. For shared environments use a separate clean volume, HTTPS, appropriate SSE proxy settings, restricted access, monitoring and a recovery plan. No independent penetration test, availability certification or production load guarantee is claimed.

**Commercial readiness.** Research inputs include noncommercial material. Broker restrictions, exchange and issuer permissions and derived-data rights require review before external use. See the [source inventory](README.md) and [pilot conditions](QUALITY.md). A proposed pilot would compare timed manual and assisted work on matched cases with rotated order and blind grading. A suggested hurdle is 25% faster with no reduction in correct cases and no critical mistakes. No human productivity result is claimed.

## 14. Demonstrate and verify the project

### Five-minute demo

| Time | Action | Point to make |
| --- | --- | --- |
| 0:00–0:30 | State the review budget. | The ranking answers a real workload question. |
| 0:30–1:30 | Open [Apollo Tyres](http://127.0.0.1:4173/#analysis/APOLLOTYRE) after startup. Switch the comparison and inspect the source. | Explain −3.37 points and why the materials comparison changes direction. |
| 1:30–2:30 | Open the downloaded [offline ITC tour](docs/tour.html). Try 27.72% and 27.73%. | Separate the reported quarter from the target and prior-year hurdle. Later tour panels describe separate studies. |
| 2:30–3:30 | Show [the audit](QUALITY.md) and public tables. | Explain the Brier comparison, review budgets and signed-finance recovery. |
| 3:30–4:30 | Run the aggregate check. Open the cohort and scoring functions. | Point to the condition preventing later labels from entering training. |
| 4:30–5:00 | State open questions. | Describe prospective testing, human evidence review, permissions and today's recommendation. |

A populated archive also supports [Review](http://127.0.0.1:4173/#home), [Companies](http://127.0.0.1:4173/#history) and [Outcomes](http://127.0.0.1:4173/#history/monitor). The shipped example works without exchange downloads. Opening the original issuer PDF requires network access.

### Commands you can explain

The first check needs only Python 3.11+ in the project root. It verifies sums, budget sizes, overlaps and weighted losses. It cannot independently authenticate filings.

~~~sh
python -B research/verify-results.py
~~~

The following use Node 24.14 or a compatible newer Node 24 release, npm and Chrome. The build prepares the research snapshot, type-checks the client and bundles web assets. Windows PowerShell users can run npm.cmd.

~~~sh
npm ci
npm run build
npm test
node --test research/app.test.js
npm run test:pilot
npm run test:browser
node tests/tour-browser.mjs
node tests/stream-browser.mjs
node tests/session-browser.mjs
npm start
~~~

For the Python research tests use a separate environment with the [research dependencies](research/requirements.txt).

~~~sh
python -m pip install -r research/requirements.txt
python -B -m unittest discover -s research -v
~~~

This release check covered 93 application tests, five JavaScript research tests and eight Python tests. The browser pilot checks six company examples against the repository ledger. It does not independently authenticate issuer PDFs. The stream test simulates a new filing, correction and duplicate. The session test exercises two tabs and logout. These tests cannot establish live exchange availability or analyst time savings.

### Three levels of reproducibility

1. Anyone with the checkout can inspect the code, run selected examples and check the published arithmetic from [public aggregates](research/results/india-411/).
2. [The original replay](research/replay-metrics.mjs) needs the private SQLite archives and evaluation exports. [Outcome recovery](research/resolve-missing.mjs) and [rank comparisons](research/rank-check.mjs) also require the adjudication packet. See [the audit](QUALITY.md) for the sequence.
3. [The frozen cohort check](research/check-frozen.py) verifies the expected December capture in matching local archives. Fresh downloads can differ. Public aggregates cannot recreate raw filings or independently establish a prospective result.

### SQL you may be asked to write

These read-only examples assume the relevant archive database and tables. The first finds backlogs. Count document versions separately from companies. A large number of attempts can indicate a source or parser problem.

~~~sql
SELECT period, status, COUNT(*) AS documents,
       COUNT(DISTINCT code) AS identified_companies,
       MAX(attempts) AS most_attempts
FROM filings
GROUP BY period, status
ORDER BY period DESC, documents DESC
LIMIT 20;
~~~

The second expands each saved JSON cohort and keeps every forecast even if no outcome exists. An inner join drops unknowns. The join uses both target and code. This counts records currently present. The formal research readout also checks publication, receipt time and the saved manifest.

~~~sql
WITH forecasts AS (
    SELECT r.target, json_extract(j.value, '$.code') AS code
    FROM forward_runs AS r, json_each(r.body) AS j
)
SELECT f.target, COUNT(*) AS frozen,
       COUNT(o.code) AS recorded,
       COUNT(*) - COUNT(o.code) AS unresolved
FROM forecasts AS f
LEFT JOIN forward_outcomes AS o
  ON o.target = f.target AND o.code = f.code
GROUP BY f.target
ORDER BY f.target;
~~~

### Code map

| Topic | Open | What to find |
| --- | --- | --- |
| Filing admission | [Exchange](server/exchange.mjs), [quality](server/quality.mjs) | Context, units, identities, signed credit. |
| Time and features | [Indian model](server/indian-model.mjs), [ensemble](server/ensemble.mjs) | firstReports, cohorts, train, evaluate, indicators, boost, ensemble. |
| Workload | [Review budget](server/review-budget.mjs), [replay](research/replay-metrics.mjs) | Rounding, frequency baseline, resampling. |
| Forecast integrity | [Forward ledger](server/forward.mjs), [monitor](server/monitor42.mjs) | Capture guards, saved ranks and provisional matches. |
| Evidence | [Source book](server/source-book.mjs), [analyst](server/analyst.mjs), [citations](server/citation.mjs) | Source, retrieval limits and refusal conditions. |
| Access controls | [Vault](server/vault.mjs), [protection](server/protection.mjs) | Personal feed and configuration boundaries. |
| User experience | [Review](src/Home.tsx), [finance](src/finance.ts), [pilot](tests/pilot-browser.mjs) | Global rank, comparison period and independent calculations. |

## 15. Mock interview

**1. What is one row?** One issuer at one origin quarter, with information available by a cutoff, a next-quarter target, a comparison threshold and eventually an outcome. The same issuer can appear in multiple quarters.

**2. Why would anyone use this over a spreadsheet?** A spreadsheet is enough for one company. Repeated discovery, consistent identities, comparable periods, source links and saved rankings become harder to maintain for hundreds. I would test the productivity benefit with real analysts before making a commercial claim.

**3. Why classify an event instead of forecasting the exact margin?** The user decides which reports to read. A binary event directly supports that decision. It loses severity because 2.1-point and 15-point declines count once each. A future comparison could use continuous forecasts or severity-weighted utility under agreed costs.

**4. What is the strongest baseline?** For the shortlist, carry forward the latest margin. The reference quarter is already known, so the distance to it is informative. For probability loss I used a smoothed historical event frequency conditional on that gap.

**5. Did your model beat it?** It reduced historical Brier loss by 5.8% against the frequency estimate. After reconciliation it found one fewer event at 20% and tied at 30% against carry-forward. I cannot claim a sustained ranking advantage.

**6. Why invest in machine learning when the rule is competitive?** The experiment reveals which decisions warrant complexity. A well-calibrated probability could help prioritise investigation. For a fixed reading list the rule may be preferable. A credible negative result prevents an unsupported rollout.

**7. Why avoid a random split?** It could let later quarters inform earlier ones and mix closely related cases. Chronological training with publication checks and held-out companies reduces those risks. It cannot erase selection effects from a reconstructed archive.

**8. Did you tune on the test data?** Historical results influenced later experiments. Treat those later comparisons as exploratory. The next reliable decision needs independently recorded rules and several fresh periods. The December capture is one cohort with a later-recorded digest.

**9. How did you handle class imbalance?** I report the base rate, precision, recall and probability error. Training uses ordinary binary loss. Reweighting or oversampling might alter probability interpretation and would require checking calibration on naturally distributed cases.

**10. Why standardise regression when trees do not need it?** The penalty and gradient size depend on input scale. Standardisation makes the penalty more comparable across features. Tree thresholds largely depend on ordering.

**11. Why shallow trees instead of a large neural network?** Financial inputs are structured, there are few independent dates and the baseline is strong. Modest interactions are cheap to test. More model capacity needs evidence on fresh data.

**12. How could a confident alert be wrong?** A one-time charge may disappear, seasonal earnings may rebound, inventory may reverse or a corporate action may disrupt comparability. The accounting bridge cannot forecast management's response.

**13. How do you handle revisions?** Preserve them for inspection and keep the first eligible original and saved rank. Replacing historical inputs with later revisions creates hindsight. A separate restatement analysis answers another question.

**14. Why are missing outcomes serious?** Missingness may concentrate in reorganisations or complicated reports. Assigning every missing result a non-event biases rates. Dropping them before selection changes the budget. Keep their slots, report known denominators and bound differences using unmatched picks.

**15. What does an interval crossing zero mean?** Data and resampling assumptions are compatible with gains and losses. That cannot establish equality. Missing-label bounds separately describe possible resolutions without a statistical sampling model.

**16. Is the model explainable?** I can show source facts, exact cost contributions and model score components. Correlated inputs share information. Tree contributions depend on the fitted structure. Explanations cannot prove causality.

**17. Why did extra documents fail to increase hits?** Sparse coverage, extraction errors and pressure already visible in the accounts are plausible explanations. A rank can move far from the cutoff without changing a selection. The test directly established changes in coverage, ranks and hits.

**18. Is this generative AI or retrieval-augmented generation?** A pretrained text encoder retrieves and filters excerpts. No generative model writes a narrative from them. The analyst still checks the original page.

**19. How would you handle a new company?** Show available statements, mark insufficient history and withhold the unsupported score. A sector average cannot silently replace the firm’s history.

**20. How does a live update work?** A collector discovers, validates and persists a notice, then signals connected clients over SSE. The browser refreshes affected data. Private prices use a separate WebSocket. A new alert does not mean every model retrained instantly.

**21. Biggest engineering risk?** Single-service ownership simplifies coordination but constrains write concurrency and availability. Test backup restoration, worker restarts, delayed data and source outages before offering a shared service.

**22. Would profitable trades follow?** No. Expectations, prices, position size, liquidity, transaction costs and a defined trading strategy matter. The study predicts accounting events and evaluates a reading budget.

**23. How would you measure business value?** Measure extra confirmed findings per 100 reviews, missed severe cases, minutes per correct finding and error costs. Compare with the team's current process on equivalent tasks. Adoption and willingness to pay are unmeasured.

**24. What did you personally build?** Explain your own decisions, implementation and tests truthfully. Distinguish your contribution from AI-assisted coding. Reproduce one formula, trace one label and defend one rejected experiment without relying on a script.

**25. What would you improve first?** Independently verify identity exceptions and recovered labels. Run a locked forward comparison and a blind evidence review. Better labels currently have a clearer justification than more model complexity.

## 16. Last rehearsal

Close the guide. Draw the September-to-December timeline. Calculate Apollo’s margin on paper. Explain why ITC can improve sequentially and still trigger an annual alert. Write the cutoff condition and the left join from memory. State both baselines, their denominators and what each result permits you to claim.

| Number to remember | Meaning |
| --- | --- |
| 2 points | Annual event threshold. |
| 70 days | Time after the origin quarter used for the input cutoff. |
| 24 | Financial inputs to the default ensemble. |
| 289 / 2,334 / 11 | Tickers, forecasts and shared calendar quarters. |
| 2,178 / 692 | Original known outcomes and events in the probability study. |
| 0.167245 vs 0.177584 | Brier loss against the frequency benchmark. |
| 2,190 / 698 / 144 | Reconciled known outcomes, declines and unresolved cases. |
| 290 vs 291 · 406 vs 406 | Model versus rule hits at 20% and 30% after reconciliation. |
| 199 | Unique forecasts in one December cohort, pending at release. |

**Closing sentence** — “I measured whether an analyst would actually find more problems with the same amount of reading. That test changed how I would use the model.”
