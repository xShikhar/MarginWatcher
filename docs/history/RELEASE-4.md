> Archived release notes. See the [current guide](../../README.md) for setup and [current results](../../QUALITY.md) for the latest evaluation.

# MarginWatch 4.1 · Indian earnings and market monitoring

> Historical release notes. The figures and interface descriptions belong to this release. For the current app, use the [README](../../README.md), [Terminal guide](../TERMINAL.md) and [deployment security guide](../../SECURITY.md).

[Open the lab](http://127.0.0.1:4173/#history) · [Market desk](http://127.0.0.1:4173/#desk) · [Alert inbox](http://127.0.0.1:4173/#alerts)

## An analyst’s first review

1. Open Earnings lab, select Review queue and choose a ranked company. Read the target quarter, exact annual decline threshold, training rate and largest contributions. A high score means it may be worth checking the accounts. It says nothing about the direction of the stock price.
2. Inspect the underlying quarter and compare the same season a year earlier. Open XBRL to audit the source, use the period button to inspect line items, or export the whole series with filing dates and file digests. Quarter history uses NSE consolidated Ind AS filings. Results monitors BSE notices and its supported XBRL statements separately. The original company analysis also carries a dated research sample.
3. Check the company's previous model errors. Ask about this company and select “Explain the margin risk”. The analyst links the score to the current filing and seasonal comparison. Use Market details to check trading context and disclosures.
4. Follow the stock. Open Alerts, then Save and scan. Only the selected security codes and thresholds go to this workspace. Updating a browser watchlist is separate from replacing server rules. Restore saved list synchronises the saved settings back to a browser. Pause deletes the rules and keeps prior messages.
5. Use Backtest to compare three ranking methods with the same review budget. In Review queue, switch between the fitted model, carrying the latest margin forward, repeating the annual change or the intersection of all three shortlists. The risk column always displays the logistic estimate. Export all predictions to audit missing outcomes, errors and source filings. This file is for retrospective analysis and contains outcomes.

## What's live

| Source | Delivery | How to tell |
| --- | --- | --- |
| BSE corporate announcements and financial results | Server checks by default every 90 seconds with backoff. Feed windows can omit releases during downtime. | Results shows per-source timestamps, errors and review cases. |
| [NSE historical results](https://www.nseindia.com/companies-listing/corporate-filings-financial-results) and [integrated filings](https://www.nseindia.in/companies-listing/corporate-integrated-filing) | On startup, the worker indexes up to 28 completed quarter ends. It rechecks the latest index every 15 minutes, the preceding quarter every six hours and older periods monthly. Retrieval is sequential with a delay and source backoff. | The lab displays counts, outstanding files, time of calculation and source status. The worker publishes updated analyses approximately every 90 seconds while data changes. |
| BSE equity bhavcopy | End-of-day close and liquidity statistics. The latest 21 available daily files support rolling comparisons. | The desk shows the actual trading session. |
| [Upstox V3](https://upstox.com/developer/api-documentation/v3/get-market-data-feed/) | In 4.1 the optional binary feed used LTPC during weekday 09:15–15:30 IST. Snapshots are attempted on initial connection and approximately every 30 seconds during outages. No weekend or special-session calendar. | Check Alerts for connectivity and subscription count. Each recent quote has a timestamp and source. Expiration is two minutes. No token means no intraday data. |
| Server events | New information reaches open tabs via server-sent events with a 30-second polling fallback. | Network connection and source health are distinct. |

Backfill prioritises new releases, saved watchlists and recent BSE turnover. The worker admits only validated, reconciled documents. Original data coverage depends on exchange availability, source terms, issuer identifiers and accounting templates. Legacy reports can have an ISIN in the NSE index only. The join requires matching URL, symbol and quarter. Older repeated quarter dates are checked against internal statement dates to exclude cumulative amounts. Revisions remain visible. Unavailable fields stay missing. Set MW_NSE=off to use the existing validated history without network requests to NSE. MW_QUARTERS configures the historical index depth from 6 to 40. A fresh install rebuilds from public sources and does not bundle the local exchange database.

## The research question

Will consolidated operating margin fall at least 2 percentage points from the same quarter last year? The proxy equals (operating revenue − expenses + finance costs) / operating revenue. It retains depreciation. Banks, standalone statements and unsupported taxonomies may lack comparable inputs. This is a screen for investigation.

At the end of day 70 IST after each completed quarter, require a matching original filing for that quarter, the previous quarter, the same quarter last year and the seasonal reference three quarters back. Optional history extends to eight quarters back. Require consistent BSE code, NSE symbol and ISIN. Older NSE web templates can omit the BSE code or the primary duration context. A unique matching symbol and ISIN from another filing with an explicit BSE code are required in this case, together with exact quarter dates, currency and statement basis. An unresolved identity or inconsistent period stays out of the model.

Fit two models on outcomes already reported by the cutoff. The first is a ridge logistic regression. The second uses 36 depth-two gradient boosted trees with training-only quantile splits, regularised Newton steps and a minimum leaf size. Average the log odds before converting to risk. The 24 inputs cover seasonality, margin variability, the gap to a two-point drop, sales momentum and costs. Missing optional history uses available observations or neutral changes. The feature contributions explain log odds relative to a model baseline, including tree path changes. They do not establish causality. See [model](../../server/indian-model.mjs) and [feature and tree implementation](../../server/ensemble.mjs).

The worker caches the results of each training window by the exact features, identities and training labels. It joins subsequent outcomes after computing the ranks. A different filing or newly available label updates affected windows. Missing outcomes are excluded from observed denominators and stay visible.

The default review budget is 20% rounded up within each quarter. Review 5%, 10%, 20% or 30% of the same eligible companies for each method. Compare the earnings model, the previous six-feature logistic regression, carrying the last margin forward and repeating the latest annual change. Precision is the proportion of reviewed results that qualified. Recall is the fraction of all observed events found. Higher precision with a shorter queue often comes at the expense of recall. Probability error uses the Brier score across all labelled forecasts. Smaller values are better.

The comparison resamples paired target quarters 1,200 times for the middle 95% of the pooled precision difference. It requires at least eight comparable quarters. Shared companies, correlated consecutive quarters and incomplete outcomes limit this estimate. The latest four quarters are a retrospective subset. Current trading activity determines download priority, so both selection bias and changes in archive availability matter. The tests do not establish a trading return or guarantee a model advantage.

**Forward validation.** The app saves the first eligible cohort with at least 40 companies before the target quarter closes and before results are known. Its saved date, scores, selected ranks, threshold and source links stay fixed in the local SQLite volume. The first matching original result published after capture is stored for each company. Download [recorded forecasts](http://127.0.0.1:4173/api/v1/forward.csv) separately from [retrospective predictions](http://127.0.0.1:4173/api/v1/india-model.csv). The backtest CSV includes ranks and the default 20% selections. Reconstruct any other selection with rank ≤ ceiling of the chosen fraction times the eligible count. The recorded cohort can differ from a later reconstruction.

## Connect a personal Upstox account

1. Sign into [Upstox Developer Apps](https://account.upstox.com/developer/apps) directly. Open Analytics and use your existing token or generate one. Keep the value private. No trading permission, password, OTP or client secret is needed by the app.
2. Start the local Compose service. From the folder containing package.json, run **npm run upstox**. Enter the Analytics Token at the hidden terminal prompt. It goes to the local Docker service over stdin. The command checks authorization over HTTPS before saving it in a mode-0600 file in the local data volume. This file is readable by the service and Docker administrators. Protect the volume and its backups. The application reloads the file automatically. The token is never needed in chat.
3. Run **npm run upstox -- status** to check authorization. The [Alerts page](http://127.0.0.1:4173/#alerts) shows actual feed status. A successful authorization outside trading hours cannot confirm quote delivery. Follow stocks and save the watchlist for monitoring. Market keeps the official daily close visible. In [Terminal](http://127.0.0.1:4173/#terminal) check the quote timestamp and feed label.
4. Use **npm run upstox -- disconnect** to remove a locally saved token. Revoke it in Developer Apps to invalidate it at the provider. A configured MW_UPSTOX_TOKEN takes precedence and is managed through the host. The helper only manages the loopback Compose deployment. Use a secret manager for hosted installations.

See [Upstox Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/) for permissions, lifetime and account limits. Check your market-data rights before offering access to others.

## Local operation

Start Docker Desktop and run the following from the directory containing compose.yaml.

~~~powershell
docker compose -p marginwatch-app up --build --detach --wait
docker compose -p marginwatch-app ps
~~~

Local Compose binds 127.0.0.1:4173, uses one local profile by default, restarts unless stopped, and keeps databases in the filings volume. Leave Docker and the machine running for continuous monitoring. Avoid removing the volume when updating. The server retains up to 1,000 messages per user and shows the most recent 100. Close and volume rules scan the latest available close at save time and new sessions thereafter. Each daily move, volume signal and intraday direction is deduplicated. The minimum close liquidity filters are ₹1 crore turnover and 100 trades. New disclosures and eligible filed results are monitored after saving. No email, trading orders or external messages are sent.

Supply the authorised [Upstox Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/) as MW_UPSTOX_TOKEN in a private environment or hosting secrets. Recreate the container after rotating it. MW_QUOTE_CODES accepts additional comma-separated BSE codes. The current subscription order is recently focused stocks, saved monitoring codes, browser watchlist, default instruments and configured extras, capped at 300 equity codes. Multi-account deployments must designate MW_QUOTE_USER to limit broker data to one authorised account. Quote values are kept in memory. Triggered alerts can include the trade that caused them. Use only with appropriate market-data entitlements.

## Private cloud deployment

The provided [Railway configuration](../../railway.json) builds the Node 24 Docker image, checks /health/ready and starts one instance. Use a private project and review the service plan, exchange access and redistribution rights before making it reachable. No hosting account, token or password is included.

1. Deploy this directory as the service root. Mount a [persistent Railway volume](https://docs.railway.com/volumes) at /data. Disable sleeping for ongoing monitoring. Use one replica, a managed HTTPS domain, and a volume backup schedule. Size for the bundled local model, SQLite history and source downloads. Monitor RAM and disk growth.
2. Use the [current public origin and authentication settings](../../SECURITY.md#configuration). In the service secret manager set MW_USERS_JSON to a JSON object mapping each username to a distinct, randomly generated password of 16 to 256 characters. Use up to 30 named accounts. Keep secrets outside the source tree. The environment is the account directory. Rotate secrets by redeploying. The server derives salted scrypt hashes in memory and invalidates all sessions on restart. Sign out from Alerts. Sessions expire after 12 hours. On shared devices, use distinct browser profiles. Local browser storage is not an encrypted vault.
3. On Railway, set RAILWAY_RUN_UID to 0 if the mounted volume requires root for initial ownership. The startup wrapper checks the mount, assigns its directory to the image's node user and drops privileges before starting the server. The cloud configuration enforces authentication and Secure cookies. Never set MW_LOCAL_ONLY on public infrastructure. Keep the service behind TLS, use rate limiting at ingress and disable buffering for /api/v1/live/events.
4. Verify /health/ready returns 200, anonymous /api/v1/live returns 401, login succeeds, the alert inbox survives a restart and both exchanges report recent checks. The readiness endpoint verifies application availability. It does not guarantee exchange delivery. Inspect the actual source times and the first accepted documents.

This is a single-writer design. A background thread handles history retrieval and model fitting, while the API serves cached summaries and SSE updates. A separate worker runs local text inference. SQLite uses WAL for concurrent reads and durable state. To scale across replicas, move state to a shared database, run one elected collector per source, and introduce a shared event bus before enabling more replicas. No high-availability or load-test claim is implied.

## Verification

Run npm ci, npm run build, npm test and node --test research/app.test.js. Python checks use python -m unittest discover -s research after installing the research requirements. For a populated instance, set TEST_URL to its local URL and run node tests/lab-browser.mjs. Without TEST_URL that browser test expects developer snapshots in var/nse-stage/nse.sqlite and var/desk-v3.sqlite and runs a disposable authenticated service. The API endpoints /api/v1/history, /api/v1/history/{BSE code}, /api/v1/india-model.csv and /api/v1/inbox use the current workspace session. No simulated price, accepted filing, model score or personal account is created by these endpoints.
