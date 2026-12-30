# MarginWatch · India results monitor

This page covers the quarterly BSE importer. The [market desk](DESK.md) covers official closes, disclosures and holdings. The [Terminal guide](TERMINAL.md) explains private quotes, candles, news and the depth feed. For NSE archive and model history see the [4.1 release notes](history/RELEASE-4.md).

## Use it on a results day

Run **docker compose -p marginwatch-app up --build --detach --wait** from the folder containing compose.yaml. Open [Results](http://127.0.0.1:4173/#results). The computer, container engine and service must stay on and online to keep collecting. A browser is only required to view the application and receive tab notifications. No separate scheduler, model download or API key is required.

1. Check **Source health** for the last successful request to each source. A current source can have zero entries. The filing inbox retains earlier records even after a feed rolls over.
2. Search by name, exchange code or indexed ticker. **Meetings** lists scheduling announcements, which may already have passed. **Notices** includes likely results, presentations and calls. These are keyword matches and can be wrong. Click the source to check.
3. **Financials** shows statements that passed automated checks. Click a row to inspect the reporting basis, audited status if available, board date, original links, context ID, XBRL fields, normalized amounts and file digest. Use CSV to export those fields.
4. Use **Analyze company** to explore costs per ₹100 of sales or test a change in pricing. **Follow** adds a new issuer and its reporting basis to this browser's watchlist. The original 12 tickers remain visible. The analysis and AI always use the latest eligible statement for the selected company and basis. Older filing details and CSV remain specific to the selected document.
5. **Enable alerts** requests browser permission for this tab. With the tab open, a new checked result across the monitored feed triggers an in-app message and, where supported, a desktop notification. Follow controls watchlist membership. Notifications cover all new checked results and exclude the initial archive. There is no background email, SMS or closed-browser push.

## Walkthrough with real documents

The five labeled archive entries are a small historical sample. A fresh installation requests their public documents when needed. No historical import is presented as a newly issued result.

- [Tembo Global Industries, BSE 544987](https://www.bseindia.com/XBRLFILES/IFIndasDuplicateUploadDocument/Integrated_Finance_Ind_As_544987_26122026030903_IFIndAs.xml) contains quarterly and cumulative contexts. The unaudited standalone quarter ending 30 September 2026 reports ₹170.7615 crore in operating revenue, ₹153.2430 crore in expenses and ₹7.9797 crore in finance costs. The operating profit proxy is ₹25.4982 crore, or 14.93%. The normalized amounts and source digest are bundled for this one historical example if its download fails.
- [Oval Projects Engineering, BSE 544498](https://www.bseindia.com/XBRLFILES/IFIndasDuplicateUploadDocument/Integrated_Finance_Ind_As_544498_26122026173541_IFIndAs.xml) has no supported three-month income statement. Look in **Review**. Its cumulative data stays out of quarterly charts.
- Open [Apollo Tyres](http://127.0.0.1:4173/#analysis/APOLLOTYRE) and ask “What did management say about raw material inflation?” Check the passages against the [Q2 FY27 earnings call](https://corporate.apollotyres.com/content/dam/orbit/apollo-corporate/investors/shareholding-information/investors-call-transcript/2026-27/Q2FY2027-Analyst%20Call%20Transcript.pdf#page=3). Retrieval needs a successful PDF download and readable text. Siti Networks and ADC India Communications illustrate a follow-up and a scheduled meeting.

## What updates automatically

The server polls [BSE Financial Results](https://www.bseindia.com/Data/XML/FinancialResultsFeed.aspx) and [BSE Corporate Announcements](https://www.bseindia.com/data/xml/announcements.xml). It attempts to process supported documents across the feeds, including issuers outside the original watchlist. No NSE collector, equity price feed or complete historical backfill is included.

- **Timing.** The default check interval is 90 seconds per source. Publication delays, exchange availability, parsing time and retries can extend this. An announcement may precede structured XBRL. If the service sleeps through a short feed window, a filing may be missed. The UI distinguishes first observation, exchange publication time when supplied, and the end of the financial period. Times are shown in IST.
- **Ingestion.** The collector checks source URLs, response sizes and timeouts. BSE uses HTTP/2 with an HTTP/1.1 fallback for unsupported connections. It handles ETags if present, skips previously seen links and persists jobs before parsing. A rate-limited consumer prioritizes results. Feed failures trigger exponential backoff up to 30 minutes. Document transport errors get up to five retries with increasing delays. A later success clears the error. A visible review reason indicates an unsupported document or a problem requiring inspection.
- **Checks.** XBRL needs an issuer match, an eligible undimensioned 85–99 day period, a recognized standalone or consolidated basis, INR amounts and a supported expense. The latest eligible quarter must match the feed end date when supplied. Divide rupees by 10 million to obtain crore. Validate income against revenue plus other income and profit before exceptional items and tax against income less expenses. The tolerance is the larger of ₹0.001 crore and 0.01% of sales. Missing, conflicting or unsupported statements, including many financial-sector formats, do not update charts. A reconciliation is an arithmetic check, not an audit opinion.
- **Comparisons.** Profit proxy equals operating revenue minus total expenses plus finance costs. This retains depreciation and excludes other income. The tracked expense is the original mapped line where available, otherwise the largest suitable supported line. Only the same reporting basis and expense can be compared. Prefer year over year and offer adjacent quarters where available. Without a match the UI shows the single period and simulations. Newly collected consolidated data from September 2026 onward can replace the original watchlist's displayed figures. Standalone results have a separate identity.
- **Revisions.** The key combines scrip and document URL. An identical most recent document digest for the same period and basis is suppressed. Distinct links with different content remain in the ledger, ordered by period and first observation. Inspect additional filings before relying on differences. A file silently replaced at an unchanged URL will not be discovered by this collector.
- **Delivery.** Server-sent events broadcast a version and health update. The browser refreshes the India catalog and inbox on version changes. An independent 30-second status check recovers missed updates. The US research snapshot stays unchanged.

## How Ask AI works

The [quantized MiniLM encoder](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) runs inside a Node worker using ONNX Runtime. Startup verifies the weights and tokenizer. See model/NOTICE.md and model/LICENSE. The worker matches English questions to supported analyses using embeddings and explicit rules. The server calculates financial answers from stored facts. Try “Which firms grew revenue but lost margin?” with the original watchlist selected. For a company, try “How much pricing offsets a 10% cost shock?” The example assumes a one-month delay, fixed volume, full exposure and unchanged mix. Use Pricing simulator for different assumptions.

The PDF path indexes up to 100 financial passages in the first 40 pages of a text-readable document. It selects up to 28 candidates from five recent documents for that issuer, ranks them by semantic similarity and can display two short excerpts with page links. A passage can be an analyst's comment or a partial sentence. Check the speaker, period and surrounding context. Scans need OCR, which this release does not provide. The system does not generate new quotations or use a hosted language model. Keep sensitive material out of questions.

## Operations

| Setting | Purpose |
|---|---|
| MW_POLL_SECONDS | Interval in seconds, bounded to 60–1800. Edit the Compose environment or set before starting Node. |
| MW_STATE | Writable data directory. Defaults to var/live for Node and /data in the container. |
| MW_LIVE=off | Start the historical research site without the collector or model. |
| HOST, PORT | Node bind settings. Compose exposes the site on loopback port 4173. |

Compose uses the named volume marginwatch-app_filings. Keep one live service per volume. A normal **docker compose -p marginwatch-app down** retains the data. Avoid removing the volume. Stop the service before making a filesystem backup of the entire data directory, including any SQLite sidecar files. Restore to a separate volume first and check the counts and sample hashes. The ledger retains filing metadata, parsed figures and selected PDF passages. It does not store complete source PDFs. Catalog history grows with new filings. Monitor disk use, job lag and feed age.

| Endpoint | Purpose |
|---|---|
| GET /health/ready | Checks the packaged research snapshot. This can succeed during an exchange outage. |
| GET /api/v1/live | Check per-feed success, error, retry time, counts, AI readiness and ledger version. |
| GET /api/v1/live/events | Server-sent status events and a 20-second keepalive. A separate named terminal event carries batched prices and depth to the entitled account. Disable proxy buffering. |
| GET /api/v1/india | Active consolidated watchlist and additional supported company statements. |
| GET /api/v1/filings?filter=results&search=544987&page=1 | Search the persistent inbox. Filters include all, results, notices, scheduled and review. |
| GET /api/v1/filings/{id} | View facts, evidence tags, excerpts and provenance. |
| POST /api/v1/analyst | JSON body with question and symbol. An empty symbol selects the watchlist. |

The default deployment is for local research. See the [current deployment boundary](../SECURITY.md). Before external deployment, check the data and redistribution terms for each source, put authentication, TLS, rate limits and monitoring in front of the service and arrange a continuously available host. For horizontal scaling separate ingestion from web serving, use one scheduled feed consumer, a transactional shared database, distributed notification delivery and independent inference workers. The current local process caps simultaneous event streams at 150 and the model queue at 15. These are bounds, not performance guarantees.

## Verify a release

After **npm ci** and **npm run build**, run the following in a checkout with Chrome installed.

~~~sh
npm test
npm run test:browser
node tests/stream-browser.mjs
~~~

The first two suites and the simulated filing-day test work without contacting the exchange. The isolated browser test streams a synthetic quarter, a correction and an invalid update into a temporary in-memory application. It checks that Chrome loads once and the prior valid result survives. The tests use no production ledger.

Use **npm run test:live** against the running service after the historical imports are ready. Set TEST_URL to override the local URL and REQUIRE_TRANSCRIPT=1 to require an actual PDF page link. The live smoke test uses a fresh temporary browser profile. Its archived examples may eventually move down the inbox as new filings arrive.
