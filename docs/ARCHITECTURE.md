# MarginWatch system design

## Live system · 4.11

~~~mermaid
flowchart LR
  BSE["BSE results and notices"] --> P["Independent pollers"]
  P --> Q["Deduplicated jobs"]
  Q --> V["Validate XML, units and reporting basis"]
  V --> F[("Filings and review queue")]
  NSE["NSE historical statements"] --> H["Archive worker"]
  H --> A[("Statement revisions")]
  A --> R["Dated features and margin ranks"]
  T["Reports, calls, market context"] --> E["Evidence workers and MiniLM"]
  E --> S[("Saved forecasts and separate source reviews")]
  R --> S
  U["Optional V3 stream"] --> M["Market desk and private terminal"]
  C["Candles, quotes, news and ratios"] --> M
  M --> L[("Saved alert rules and events")]
  I[("Optional local icon pack")] --> API
  P --> M
  F --> API["Fastify API"]
  R --> API
  S --> API
  M --> API
  API -->|JSON and events| UI["React dashboard"]
  UI --> X["Local scenarios and exports"]
~~~

**One incoming filing.** [The collector](../server/collector.mjs) checks results and announcements independently. [The parser](../server/exchange.mjs) validates exchange URLs and rejects document declarations. A durable job is keyed by company and source document. A worker checks the statement and routes questionable records to review. A server-sent event prompts connected browsers to refresh changed views. A dropped connection can reconnect and read the stored state.

**One research decision.** [The archive](../server/panel.mjs) selects the comparable revision for each period. [The briefing](../server/briefing.mjs) projects the public fields and five reported quarters, preserving gaps, global ranks and true zeroes. The Signals ledger stores its own pre-result comparisons. Re-extracting a PDF can alter evidence coverage without rewriting a past rank.

**One price update.** The [market desk](../server/market.mjs) looks up a BSE code in the latest daily file and maps it to an ISIN. The [stream decoder](../server/stream.mjs) uses one authorised WebSocket and adjusts subscriptions in place. Up to four recently focused equities receive full depth. Other subscriptions use last price, time, quantity and previous close. The regular window is 09:15–15:30 IST on weekdays. The equity list is capped at 300, with up to five index subscriptions added separately. A browser watchlist accepts up to 200 codes.

The alert engine processes eligible equity price changes before the UI batches updates. [Live delivery](../server/live.mjs) sends the latest changes in 150 ms batches using a named `terminal` event on the existing server-sent event connection. The personal feed is disabled in authenticated workspaces and public configurations. A congested stream can skip a batch. The client reconciles quotes and history through separate requests. The chart updates the active bar incrementally and corrects completed minute bars by timestamp. [Terminal behaviour](TERMINAL.md#understand-freshness)

**One deployment boundary.** A single service owns a persistent volume and SQLite writers. A login is required for cloud mode. The local compose port binds to loopback. A production scale-out would first isolate ingestion, introduce a shared database and job leases, and distribute event notifications. Multiple copies of the current worker on the same archive would create contention. See [deployment security](../SECURITY.md) and [source failure checks](history/RELEASE-46.md).

## Reproducible research snapshot

### The central design decision

Filings and model evaluations change with each research release. Analyst inputs can change ten times a second while dragging a slider. The build pipeline processes the filings and fits the model ahead of time. The API serves a reproducible research snapshot. Scenario calculations run synchronously in the browser, which keeps private figures off the server.

~~~mermaid
flowchart TB
  F["Indian statements · CSV"] --> B["Python + SQLite accounting bridge"]
  S["OpenFundex · dated SEC filings"] --> M["Python · train, rank and evaluate"]
  A["Separate coverage audit"] --> V
  B --> V["Validate and package a snapshot"]
  M --> V
  V --> I["Container image · static UI and read-only SQLite"]
  I --> N["Fastify replica · versioned API"]
  N -->|Hashed assets and small JSON pages| U["React UI · company review and replay"]
  N -->|Filtered results| C["Analyst CSV"]
  U --> P["Private tab state · pricing and manual inputs"]
  P -->|Local download| C
~~~

## Live layers

Release 3 adds a persistent desk.sqlite alongside filings.sqlite. Each BSE daily file inserts its trading session and per-instrument rows in one transaction. A cached market response contains only the latest eligible rows and summary statistics from the most recent 21 sessions. Disclosures use increasing sequence numbers so a client can ask for items after its last checkpoint. Search and filtering stay independent of the quarterly parser. See [Desk operations](DESK.md) for the data boundaries and test plan.

The [live pipeline](LIVE.md) runs alongside the snapshot. Two BSE feeds supply a durable queue. The importer verifies XBRL and keeps filing versions in a separate writable SQLite database at /data/filings.sqlite in Docker. A worker handles text extraction and model inference. Server-sent events tell clients when to refresh their view. The live catalog overrides matching consolidated Indian quarters while the US replay, classic offline edition and original snapshot remain immutable. All snapshot-only replication guidance below applies with MW_LIVE=off.

## Snapshot data path and release integrity

1. **Prepare.** The Python tools in research/ normalize INR millions to crore, reconcile changes in profit and margin, filter historical US filings by date and train the classifier. Raw data is excluded from the deployable image. See [the study](../research/README.md) for input hashes and research commands.
2. **Refresh.** After updating the source data, rebuild the research outputs and run **python research_export.py** from the web project root. The application currently names the reporting periods explicitly. For a new release update the dates, label copy, issuer mapping and tests together. The default web build reuses the already checked artifacts.
3. **Validate.** The snapshot builder checks counts, margins, labels, prior filing dates, per-period rank uniqueness and benchmark totals. It verifies the SQLite artifact with a quick integrity check. A content-derived identifier covers inputs and the builder. The builder writes a temporary database and switches the current pointer after validation. The running process holds one read-only handle and changes snapshot only upon restart.
4. **Serve.** The initial page receives 12 company summaries and the list of eligible dates and budgets. The full 8,133-case panel stays on the server. The browser loads replay and research views on demand. The classic HTML download is the exception and embeds all its results.
5. **Reproduce.** Keep image digests tied to a snapshot ID. For rollback, run the previous tested image and compare readiness IDs. All replicas serving a release should use the same image. For an incompatible schema or data release use a separate traffic pool and switch clients together.

## Query plan

The database stores an events table keyed by period and CIK. Each row has an indexed rank for each of three methods. It also has a searchable name, symbol and CIK, a binary event flag, a cost-pair flag and separate JSON columns for the available and subsequently observed information. A resources table contains the company overview, study diagnostics and precomputed counts by workload.

The request schema permits only known methods, dates and budgets. The server maps ranking methods to predetermined columns. Filters use prepared statements with bound values. Pages contain 12 records. The search uses a case-folded substring check inside one quarter. Each current quarter has roughly one thousand eligible records. CSV exports retrieve the matching quarter and serialize its rows as a stream. They currently materialize the matching result in memory before streaming.

Before reveal, the API selects only the prior column and the rank, rejects outcome filters and omits all answer fields from JSON and CSV. The reveal flag is a simulation control. Anyone can explicitly request historical results. It is unsuitable for an exam where answers must remain confidential.

## API

### Terminal and market data

| GET | Response |
| --- | --- |
| `/api/v1/market` | Latest eligible BSE closing rows and recent session metadata |
| `/api/v1/live/events` | Workspace status and, for the permitted account, named terminal updates |
| `/api/v1/terminal/board?code=500325&watch=500325,500875` | Exchange state, selected quote, watchlist and benchmark snapshots |
| `/api/v1/terminal/chart?code=500325&interval=5m` | IST-aligned OHLCV bars and a partial-history flag. Intervals are 1m, 5m, 15m, 1h, 1D and 1W. |
| `/api/v1/terminal/research?code=500325&view=company` | News and company-versus-sector ratios. A failed source returns null independently. |
| `/api/v1/mark/{isin}` | A local SVG when available, otherwise HTTP 204. Public deployments return no image. |

The three [terminal routes](../server/terminal.mjs) require feed access, a configured credential and a six-digit BSE code. They return private, non-cacheable responses. The server deduplicates pending requests, caches up to 48 responses in memory and resets that cache on credential changes. The application limits concurrent upstream requests to seven and new requests to 90 per minute for this client. These are local limits. The optional icon endpoint has [separate cache rules](../SECURITY.md#application-safeguards).

### Research snapshot

| GET | Response |
|---|---|
| /health/live | Process liveness |
| /health/ready | Access to the loaded snapshot and its ID |
| /api/v1/overview | Indian companies, periods, review budgets and release ID |
| /api/v1/evidence | Validation coverage, model comparisons, 45-day sensitivity and missing-result bounds |
| /api/v1/replay | Ranked list and optionally revealed outcomes |
| /api/v1/replay.csv | Matching records across all pages under the same filters |
| /api/v1/offline | Original standalone dashboard as an attachment |

A sample review request is [the September 2025 shortlist](http://127.0.0.1:4173/api/v1/replay?period=2025-09-30&budget=20&method=0). A malformed query returns HTTP 400. The X-Snapshot response header identifies the version used for the financial JSON and CSV routes.

| Parameter | Contract |
|---|---|
| period | Required ISO quarter-end date from overview |
| method | 0 for last margin, 1 for repeating a year-over-year change, 2 for logistic regression |
| budget | 5, 10, 15, 20, 25, 30, 40 or 50 percent, rounded up separately by quarter |
| reveal | false by default. True returns actual results and historical comparisons |
| filter | queue or all. Additional miss, false and pairs choices require reveal |
| search | Up to 80 characters, matched within a period |
| page | One-based page number. The server clamps the last page to available results |

## Production boundaries

The Dockerfile uses separate dependency and build stages, executes the web tests during the build and runs under a non-root user. Compose mounts a read-only filesystem, drops Linux capabilities and exposes the local demo on loopback. The server handles SIGTERM and closes the database. The app serves local fonts, icons and hashed bundles, with response compression, a content security policy and cache rules. Dynamic replay responses use no-store. The [account service](../server/vault.mjs) keeps session records in memory. The volume stores alert rules and inbox entries by owner in `alerts.sqlite`. An entry can include the triggering trade. Holdings and cost basis stay in browser storage. The local token helper and optional mark installer also write to the volume. Protect backups accordingly.

### Deploy to a container host

1. Build the image with **docker build -t marginwatch:release .** and test it locally. Use a controlled registry and an immutable image digest for a hosted release.
2. Route HTTPS through a load balancer to the configured PORT. The image listens on 0.0.0.0 inside its container. Keep direct container access private. Configure the readiness and liveness paths above. The live service requires one writer with a persistent /data mount. Disable buffering for event streams and monitor /api/v1/live independently of readiness.
3. Put a CDN in front of fingerprinted static assets. Cache those for a year. Revalidate HTML and snapshot metadata. Keep replay results and exports out of shared caches.
4. Establish sign-in, organization-level permissions, access logs with query-string redaction, request limits and a privacy review before accepting confidential data on a shared service. Check data and logo redistribution rights before public hosting.
5. Monitor latency by endpoint, error counts, event-loop lag, memory, export size, loaded release ID and data age. Keep the old image available until the new release passes the browser tests. The included GitHub workflow verifies a checkout. It does not publish the app.

### Scaling limits

Independent replicas are possible for the immutable research snapshot alone. Use one replica for the active service with collectors and saved state. Node's built-in SQLite API is experimental in the tested Node 24.14 environment. Synchronous reads and substring searches occupy each replica's event loop. The existing filters and precomputed ranks keep work bounded for this dataset. No production traffic capacity is claimed.

For a materially larger history, measure tail latency and event-loop lag with representative workloads. If these grow, move search and exports to workers or indexed PostgreSQL queries, paginate by cursor and stream rows directly. Keep model training outside the web process. If users need shared, persistent research books, use an authenticated write service and a transactional data store with per-organization access controls. Preserve the anonymous private mode.

## Failure behavior

Missing required research inputs fail the snapshot build or startup. A missing private feed leaves BSE daily mode available. A delayed chart request can show a labelled local preview after 300 ms. Missing icons fall back to initials. A failing request shows a retry control. A new filter cancels its previous client request. The browser does not silently replace a failed result with fabricated data. Personal scenario values remain in memory until the page is reloaded. Company changes retain separate slider settings. Export before reloading if the inputs need to be preserved.
