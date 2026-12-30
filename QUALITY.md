# MarginWatch 4.11 | Research quality review

**Local research release • 30 December 2026**

The central decision is which upcoming consolidated reports an analyst should read first. The event is a fall of at least two percentage points in the operating margin proxy from the same quarter last year. The proxy is 100 × (revenue from operations − total expenses + finance cost) / revenue from operations. It is an accounting measure and does not estimate share returns.

## What changed for the analyst

1. **Review** opens the current ranking. Reported data and a five-quarter chart support inspection on desktop. Small screens prioritise the list. Rank is computed across all eligible pending forecasts, so the focused ₹500 crore screen can skip numbers.
2. **Companies** opens the filing history. Check dates, original source, costs and year-over-year change before using a number. A change in cost share alone cannot establish causality.
3. **Outcomes** now compares the saved default model and carry-forward rule. Earlier software displayed the seasonal trial here. The filter, export, comparison counts and filing alerts now use the main model. The separate seasonal export and experiments remain available for research. The current list can change as data arrives. The captured cohort cannot expand after capture.
4. **More** contains research, sources, saved lists and alerts. The personal terminal is listed only when the private feed is active. The general market, portfolio, pricing and US study have been removed from primary navigation. Their local deep links remain for existing users. The standalone AI search entry was removed. Company-level inspection remains available.

## Historical audit

Three company panels, 289 tickers, 2,334 predictions and **11 shared calendar quarters** from March 2024 to September 2026. Both methods receive the ceiling of the percentage budget within each panel and quarter. Ranks are fixed before outcome checks. Archive numbers identify the test populations. The historical replay uses the same default architecture with its corresponding development fold.

| Capacity | Original model / rule hits | Reconciled model / rule hits | Known selected, model / rule | Alternative / rule hits |
| --- | ---: | ---: | ---: | ---: |
| 20% · 478 slots | 287 / 287 | 290 / 291 | 447 / 446 | 293 / 291 |
| 30% · 714 slots | 402 / 402 | 406 / 406 | 671 / 671 | 403 / 406 |

The correction adds 12 observed outcomes including six declines. It preserves the rankings. 2,190 have known outcomes and 144 remain unresolved. Both differences can reverse under missing labels. The 20% model-minus-rule bound is −7 to +4 hits, and the 30% bound is −6 to +6. These ranges capture missingness alone. They are not confidence intervals.

The alternative averages the model and carry-forward ranks with a weight chosen from 0, 0.25, 0.5, 0.75 and 1. Only earlier mature development panels are used, with outcomes restricted to those published by the prediction cutoff. The utility gives equal weight to known hits per slot at both capacities and breaks ties toward the rule. This exploratory candidate misses the joint hurdle. **No alternative was promoted.** Historical panels have already been inspected. A better score here would still need a forward test.

On the original 2,178 resolved cases, Brier loss was 0.16725 for the full model and 0.17758 for a smoothed one-variable frequency estimate. Recalibration increased loss to 0.16824. These probability diagnostics use the original outcome set. The ranking table explicitly separates that set from the amended one.

## Data controls

The review checked 11 NSE index periods and obtained 161 XML files out of 162 requested, including two extra index candidates. Eleven originally rejected statements reported a finance credit. Each passed the two normal income identities and the independent sum of seven expense lines. One further quarterly original was recovered on retry. The active collector retries recent eligible parser failures through its existing queue once per database. Ready documents, historical ledgers and the sealed research archives are not updated by that migration.

| Reason still unresolved | Count |
| --- | ---: |
| No single matching original in the supplied documents | 45 |
| Changed ISIN needing independent proof | 45 |
| No suitable quarterly statement | 33 |
| Incomplete statement | 10 |
| Conflicting identifier | 6 |
| Origin or prior-year reference problem | 2 |
| Target identity or period problem | 2 |
| Missing XML | 1 |

Do not infer corporate continuity from a similar ISIN or ticker. Confirm the legal entity, corporate action, consolidation scope, reference quarter and units. Exclude unconfirmed changes from scored outcomes. Suspect codes and same-quarter conflicting original identities are quarantined from the live earnings panel. High ratios remain flags for human review.

## AI validation

On an offline substitute document store with 407 passages from 150 transcripts across 30 symbols, MiniLM returned a passage for 37 of 60 deliberately unsupported questions before the change and zero afterwards. The same two location templates informed development. Ordinary returns fell from 119/120 to 47/120. The first strict filter returned 20/120. Keyword search returned 113/120 and 55/60 respectively on ordinary and control questions.

A returned passage is not a verified answer. The revised filter rejects questions, requires terms or financial synonyms in the displayed excerpt and preserves an abstention path. The programme cannot verify speaker intent. The smaller coverage may cost users useful results. Keep search secondary until two independent reviewers grade the 149 unique top-result pairs and a new set of questions is tested. Do not treat the control test as measured accuracy.

## Locked forward evaluation

The two locally stored 199-row December captures have identical content and count as one cohort. Capture occurred on 27 December 2026. Run `python -B research/check-frozen.py` to check the digests, ranks and capture dates. The code fails on a different manifest. A digest recorded after capture cannot prove independent advance registration. An archive copy does not collect future results on its own. The operational collector must have the same frozen run and be active to record matched outcomes. Use its database path explicitly for readout. New outcomes record receipt time. Missing receipt timestamps and late outcomes are excluded from the fixed-window readout, never silently treated as negative labels.

The reporting window ends after 11 March 2027 IST. Report the December result separately. Before starting the next untouched cohort, externally timestamp the universe, training rules, input and code hashes, two-point threshold, 20% and 30% primary budgets, horizon and readout. Report both primary capacities, adverse missingness, quarterly paired differences and uncertainty across time blocks. Estimate the number of periods needed before testing. One cohort cannot establish a consistent advantage. The proposed business hurdle is at least two more declines per 100 slots at both budgets with positive simultaneous lower bounds. Get the buyer to agree the threshold before using it.

## Repeat the checks

The [public tables](research/results/india-411/) contain aggregate counts and losses. Run `python -B research/verify-results.py` to verify panel coverage, budget sizes, overlap, hit counts, calibration counts and weighted losses using the Python standard library. This checks the arithmetic. With the original private archives, `node research/replay-metrics.mjs` also recomputes the original ranking, probability and calibration tables from company-level records.

Run `npm ci`, `npm run build`, `npm test` and `npm run test:pilot` with Node 24.14+ and Chrome. For the research suite run `node --test research/app.test.js` and `python -B -m unittest discover -s research -p test_research.py` with the research dependencies. The pilot browser check compares six displayed company calculations and source URLs with the repository's September data. It cannot independently authenticate the filings.

The two historical commands use the owner’s private manifests and locally cached XML files. Run `node research/resolve-missing.mjs "<review folder>"` then `node research/rank-check.mjs "<review folder>"` from the repository root. The second command needs the original SQLite archives and prediction CSVs in var. The first writes reconciliation.json and the second writes ranking-check.json in the review folder. Use a separate folder for each new adjudication. Public source alone cannot recreate these private archives.

## Conditions for an external pilot

- Confirm data-use rights first. The [Upstox policy](https://upstox.com/developer/api-documentation/api-usage-policy/) prohibits third-party display of broker market data, including free access. Authenticated or publicly configured workspaces now disable broker access, even if a credential was supplied. Keep shared environments separate from any personal volume.
- The [README](README.md) lists Fliar inputs under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Obtain suitable rights or replace and rebuild affected data and derived outputs. Check the [NSE policy](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/NSE_Data_Sharing_and_Usage_Policy_0.pdf) and BSE, issuer, PDF, logo and model permissions independently. No commercial licence is included.
- Use approved material, separate storage, controlled access and tested restore and deletion procedures. [Deployment notes](SECURITY.md) describe the supported single-replica boundary. Validate isolation, monitoring, rollback, service capacity and incident ownership in the actual proposed environment.
- Time 12 analysts on two three-company packets, rotating manual versus application order and material. Blind grading to the tool. Record timeouts, critical errors, assistance, accuracy and median paired time saving. The proposed internal gate is 25% faster with no reduction in correct cases and no critical app errors. Require fresh cases and repeat use before claiming a buyer benefit.

This release is ready for local evaluation. Human citation grades, repeated prospective results, an analyst study and commercial permissions remain open.
