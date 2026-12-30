# MarginWatch · Interview guide

[Project](https://github.com/xShikhar/MarginWatcher) · [Tour](docs/tour.html) · [Study](EXPOSURES.md) · [Architecture](ARCHITECTURE.md) · [Terminal](TERMINAL.md)

## Resume entry

**MarginWatch | Equity research and earnings analytics**  
Python · SQL · SQLite · React · TypeScript · Fastify · ONNX · Docker

Pick two bullets to match the role. The filing counts refer to the [28 December 2026 capture](docs/signals.png).

- Built a filing pipeline and analyst dashboard covering 19,062 validated statements from 1,715 Indian issuers, ranking 1,201 open earnings forecasts and explaining changes in profit per ₹100 of sales.
- Automated disclosure retrieval and peer comparisons, increasing four-source coverage from 4 to 106 of 694 saved forecasts during a retrospective audit while preserving original ranks.
- Evaluated 643 predictions on 77 held-out tickers across 11 quarters. Compared precision at fixed review budgets with a last-margin baseline and retained the existing model after mixed results.
- Implemented local MiniLM retrieval for annual reports and calls, with source pages, issuer checks and separate treatment of management statements and analyst questions.
- Built a read-only equity terminal with a shared WebSocket, per-account event delivery and incremental candle updates. Verified streaming depth and five indices in Chrome with a 200-stock watchlist.

For an analyst role, lead with the dashboard and audit. For data science, pair the filing pipeline with the held-out experiment. For a data engineering interview, explain deduplication, bounded parsing, durable jobs, retries and the change event that refreshes the screen.

## Two-minute demo

| Time | What to do | What to say |
| --- | --- | --- |
| 0–15 s | Open [Home](http://127.0.0.1:4173/#home). | “If you can read only five earnings reports today, which ones deserve attention? This queue ranks the risk that a company earns at least ₹2 less operating profit per ₹100 of sales than a year earlier.” |
| 15–40 s | Search ITC or open [the company](http://127.0.0.1:4173/#history/500875). | “ITC’s September 2026 margin was about 16.9%, down 12.59 percentage points year on year. The biggest adverse line was other expenses. I would open that filing to check whether the change is recurring or an accounting effect.” |
| 40–60 s | Open **How the model estimated this risk**. | “For December I compare with December last year. Using the displayed figures, 29.72% minus two points gives a warning threshold of 27.72%. We will be able to check the warning when results arrive.” |
| 60–80 s | Go to [Signals](http://127.0.0.1:4173/#history/signals), then **AI cost review**. | “I can inspect the exact text and page. Mentioning a commodity could refer to buying, selling or hedging. A person can check the context before accepting the explanation.” |
| 80–105 s | Select **Unseen test**. | “On 77 held-out tickers the candidate caught 83 observed declines at 20%, exactly as many as the baseline. Its precision was slightly higher because of missing outcomes. At 30% it caught two fewer. I kept it experimental.” |
| 105–120 s | Show [Results monitor](http://127.0.0.1:4173/#history/monitor) and [source health](http://127.0.0.1:4173/#results). | “This is where I check future outcomes and whether collection is healthy. A pending result is still unknown. The user gets a prioritised list and a way to investigate each warning.” |

If the archive is still collecting or a source is unavailable, open the [offline walkthrough](docs/tour.html). Use the date on the capture. Only claim measured time savings after a user study.

## Optional market-data demo

For a market-data role, show the [Terminal workflow](TERMINAL.md#follow-a-stock) using data you have permission to display. With private quotes disabled, show daily history and explain the live design from the [architecture diagram](ARCHITECTURE.md). Keep personal credentials, saved holdings and live screenshots out of the presentation.

Explain why the last trade time and order book time can differ. A resting order can change without a trade. The UI batches updates and samples trades, and a slow history request can show a labelled daily preview. Use [the measurement notes](BACKEND.md#terminal-delivery--410) for latency questions. Distinguish the configured watchlist size, the number of stocks that updated in the sample and the number of index subscriptions.

## Questions worth rehearsing

**Why precision at 20%?** The analyst has a limited reading budget. Select the highest-risk fifth before joining to outcomes. Count true declines among the selected companies with observed results. Report missing outcomes, precision and the number of actual declines found. A high precision alone can hide a small denominator.

**What stops leakage?** Compare the information available at the forecast cutoff with a separate outcomes table. Keep the issuer, statement basis, period and revision consistent. Freeze rankings before release. Recovered documents can improve a coverage audit but cannot silently change an earlier result. A test on new tickers over previously seen dates still needs forward validation.

**What did the AI do?** Local MiniLM embeddings rank passages. Rules check speaker and purchasing context. Statement extraction, ratios and scenario maths are deterministic. Read the original page to resolve ambiguous claims. The relevance score is uncalibrated.

**Why might a big margin change be misleading?** Small revenue denominators, changes in reporting basis or a one-off charge can dominate the ratio. Check the denominator, compare consolidated statements and inspect the notes. The ₹500 crore screen is a reversible presentation choice. It does not change the underlying model.

**How do you handle an exchange outage?** Track each source separately. Keep the existing history, display the last success and retry time, and avoid treating missing data as a new observation. Test a timeout, a header-only reply, a 429, a duplicate filing and a correction.

**Where would you invest next?** Measure time to reach a supported conclusion with analysts using the same filing set. Collect forward outcomes without tuning on them. Audit the precision of passage extraction on a blinded, labelled sample before expanding the AI claims.
