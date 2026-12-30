# MarginWatch | Which earnings reports should I read first?

An analyst covering hundreds of companies has a limited number of reports they can study in detail. MarginWatch ranks the next earnings releases by the risk of a fall in operating margin. A company goes on the reading list for investigation. The analyst checks the explanation against the actual filing.

The [current interview guide](../INTERVIEW.md) and [full audit](../QUALITY.md) cover the pooled 4.11 evaluation. The walkthrough below uses a populated archive, then focuses on the earlier 4.3 Signals experiment.

## A 90-second demo

| Time | Show | What to explain |
| --- | --- | --- |
| 0–15s | [Home](http://127.0.0.1:4173/#home) | “Imagine you have time to read five reports. This list helps decide where to start.” Point to the reported quarters in the chart. |
| 15–40s | [MosChip Technologies](http://127.0.0.1:4173/#history/532407) or the first company currently shown | “For every ₹100 of sales, how much did the company keep after operating costs?” Compare the same quarter across years. Check a cost line and open the original filing. |
| 40–60s | On the company page, open the model explanation and follow the company | “The next result is the test. The warning flags a possible drop in operating margin of at least two percentage points from a year earlier.” Show how a result can cross that threshold. |
| 60–75s | [Alerts](http://127.0.0.1:4173/#alerts) and [Results monitor](http://127.0.0.1:4173/#history/monitor) | Explain the difference between following a company locally and saving monitoring on the server. Show pending cases and the separate saved comparison. |
| 75–90s | [Signals](http://127.0.0.1:4173/#history/signals) → Unseen test | “This is a separate experiment. I evaluated whether extra information increased the number of real declines analysts found within the same review budget.” |

On 28 December 2026, the local MosChip example showed a decline from about 8.4% to −22.8% between the September 2025 and September 2026 quarters. Staff costs increased by ₹32.49 per ₹100 of sales. That is a change in the expense share. It does not establish why staff costs changed or what management will report next. Check the [prior filing](https://nsearchives.nseindia.in/corporate/xbrl/INTEGRATED_FILING_INDAS_1556695_24102025100315_WEB.xml) and [current filing](https://nsearchives.nseindia.in/corporate/xbrl/INTEGRATED_FILING_INDAS_1748391_28102026112136_WEB.xml). The application calculates operating revenue less total expenses plus finance costs, retaining depreciation.

## Optional next step for a market analyst

After checking a filing, open the same BSE code in [Terminal](TERMINAL.md). Compare the filing time with the chart interval and last trade time, then inspect depth and sector ratios if the private feed is available. The price move is context. Establishing that a filing caused it would require a separate study. For a public demonstration, use daily mode or the [offline tour](tour.html).

## The 4.3 Signals study

The working ranking on Home comes from the earnings model. Its list updates as the archive fills. The Signals experiment stores a separate cohort at a fixed time. Its features include commodity proxies, comparable companies, possible guidance, trading activity and disclosures. The live list and the saved cohort can have different counts and ranks.

The historical experiment held out company identities across 11 quarters. It ranked 851 company-quarters for 101 companies, of which 793 company-quarters had outcomes. The dates overlap development. The next test must use results published after forecast capture.

| Review budget | Last margin | Seasonal model | Signals model | 95% interval for Signals gain over last margin |
| --- | ---: | ---: | ---: | ---: |
| 20% | 108/162 | 111/161 | 112/161 | −1.50 to +7.39 percentage points |
| 30% | 157/245 | 158/242 | 158/241 | −0.48 to +3.46 percentage points |

Precision counts hits among selected companies with observed outcomes. Each method had 174 slots at 20% and 260 at 30%. Results are missing for some selections. Compared with the seasonal ranking, the extra evidence added one observed hit at 20% and none at 30%. Both primary intervals include zero. Consistent improvement remains unproven. See [the full evaluation](history/RELEASE-43.md).

The first December capture had 694 companies, with only four covering all four evidence groups. Automated transcript screening can include analyst questions. Speaker matching was added after scoring. An industry price is a proxy for costs and does not account for individual hedges. Two useful next checks are verifying the missing input sources and assessing fresh outcomes without changing the stored ranks.

## Questions to prepare for an interview

- **Why rank companies?** A team can set its review capacity. Precision at that capacity measures how many of the reviews identified an actual decline. Report missing outcomes alongside precision.
- **Why compare with a simple rule?** Last margin already contains useful information. The model must earn the extra effort against that rule and against the existing seasonal model.
- **How did you prevent information leakage?** Use dated documents available at the cutoff, train on already public outcomes, save ranks before publication and keep later disclosures separate.
- **How do you know the dashboard is correct?** Run `node research/check-live.mjs` on the local service. It checks company identities, reported values and ranks against the archive, verifies the most recent saved cohort and leaves precision empty until outcomes exist. This checks consistency with the archive. Source-document accuracy still needs sample review.
- **What is the engineering trade-off?** A background worker processes filings separately from web requests. The homepage reads a compact projection of the archive. Saved forecasts can load even when a filing writer temporarily holds a database lock. The current application runs on one host.

## Five-second pilot

Show the standalone study to a new visitor who has never seen the product. Use a mix of analysts and people unfamiliar with finance. Let each visitor start the exercise without an introduction. Keep identifying or financial information out of the notes.

1. After the screen disappears, record what the person thinks the product does, the decision it supports and what they would click. The file saves answers only if the visitor chooses to download them.
2. Score one point each for recognising margin risk, prioritising companies before results and naming a useful first action. Record mistaken stock-price interpretations separately. Count first attempts only.
3. In the working app, ask them to identify a company worth reviewing, show one reported expense change, and find the original source. Record time, wrong turns and whether they could do it without help.
4. Ask a working analyst what they use today, what evidence they would need to trust the ranking and which part they would skip. Record actual responses before reporting any usability result.

To regenerate the offline exercise from a populated local app, set TEST_URL to http://127.0.0.1:4173 and run `npm run test:home`, followed by `node research/first-impression.mjs preview/first-impression.html --test`. No names, credentials or account data are needed. The browser test verifies timing, saving and reset. Only people can validate comprehension.

## Resume draft

Built a financial research application that ranks Indian companies for earnings review, traces margin changes to filings and stores forecasts for prospective validation. Evaluated an experimental ranking on 101 held-out companies across 11 quarters, measuring precision and uncertainty against two baselines.
