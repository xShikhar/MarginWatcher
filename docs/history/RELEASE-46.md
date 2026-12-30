> Archived release notes. See the [current guide](../../README.md) for setup and [current results](../../QUALITY.md) for the latest evaluation.

# MarginWatch 4.6 · From a warning to a filing

> Historical release notes. The figures and interface descriptions belong to this release. For the current app, use the [README](../../README.md), [Terminal guide](../TERMINAL.md) and [deployment security guide](../../SECURITY.md).

[Run the app](../../README.md#run-locally) · [Demo and interview notes](../../INTERVIEW.md) · [Evaluation](../EXPOSURES.md)

## First review

Home starts with companies that have at least ₹500 crore in reported quarterly sales and five comparable quarters. In the release capture this shows 399 of 1,201 open forecasts. Smaller firms and companies with missing quarters remain in **All ranks**. Search covers the full company directory. Rank always refers to the full pending list. The filter is a workflow choice and was never applied to the historical evaluation.

Use the arrow keys on the large chart to inspect earlier quarters, or move the pointer over the plot. Gaps remain blank. Each row has its own vertical scale. Use the reported figures to compare magnitudes across companies. Use **How it works** for the definition, then open the company, check the cost bridge and open the statement. On a new installation use Company analysis or Replay while ingestion builds coverage.

## What changed in collection

- Financial results and announcements poll independently every 90 seconds by default. Streaming updates notify the browser after processing. Exchange publication delays and network failures still apply.
- The announcement feed exceeded the XML element limit used for individual statements. RSS now permits up to 12 million bytes and 190,000 elements. A tag count runs before DOM construction. Filing limits and document URL checks remain in place.
- The notices request first allows compression. A transient network failure permits one further attempt with a fresh transport. Rate limits and explicit denials trigger a 30-minute pause. Other repeated failures use a capped backoff.
- An empty announcement channel at startup or after a populated response gets one verification request. A confirmed empty period avoids repeated double requests on every poll. Results shows the last successful check, previous non-empty check when available, and the most recent dated item when supplied by the exchange.
- Seven-digit fund codes sit outside the six-digit company screen. Link and code failures are counted separately. Unsupported links are never fetched.
- On 28 December 2026 a live check showed 12,135 announcement items in 1.566 seconds including 5,256 outside the code range and 72 unsupported entries. This is a single observation. It does not establish an uptime or latency guarantee.

## Design review

The [motion lab](../../tests/motion-lab.mjs) runs 36 small prototypes in Chrome. It samples six positions along the animation timeline. The [contact sheet](../motion.png) shows an early frame. I chose a short entrance for the content, a settling motion for dialogs, a traced chart, a moving selection indicator and a brief pulse for status. Blur and large rotations made text hard to scan. The charts keep actual data points in place. Reduced motion disables decorative animation. Browser tests cover 16 routes at 320, 390, 960 and 1,440 CSS pixels. This is a functional review, without a formal accessibility audit or user study.

## Private setup

**Upstox is optional.** Daily closes, exchange monitoring and local AI run without a broker account. Create a read-only [Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/) in your Upstox developer account. With the local Compose service running, execute these from the project folder. The first command opens a hidden prompt. Enter the token there and keep it out of Git, screenshots, command arguments and chat.

~~~sh
npm run upstox
npm run upstox -- status
~~~

Open [Terminal](http://127.0.0.1:4173/#terminal) during an active session and check both the trade timestamp and the depth status. Use `npm run upstox -- disconnect` to remove the local token. Provider authentication, instrument availability and incoming ticks must be checked separately. The local credential lives in the private Docker volume.

**Hosting is a separate decision.** The public repository contains the offline walkthrough and source. The connected application currently runs locally. To deploy later, choose a Railway project, spending limit and region. Connect the GitHub repository, create persistent storage mounted at `/data`, keep one replica and set `MW_USERS_JSON` as a service secret for named accounts. Use separate demo credentials. Keep the personal broker feed disabled. Follow [current deployment security](../../SECURITY.md) for account, origin and storage settings. The checked-in [Railway configuration](../../railway.json) runs the cloud wrapper, which requires the mount and account secret.

Before sharing a deployment, verify HTTPS, sign-in and sign-out, anonymous API denial, account isolation, storage after restart, backups, collector health and delivery of a real filing to an open browser. Check source and market-data permissions for the intended audience. Some research inputs have noncommercial terms. No commercial clearance or public service is implied by this release.

## Reproduce the checks

Use Node 24.14+ in the 24.x line, Chrome and the [Python research requirements](../../research/requirements.txt). The tour can be built and checked without a broker, exchange connection or live database.

~~~sh
npm ci
npm run build
npm test
node --test research/app.test.js
python -m unittest discover -s research -v
npm run design:lab
node research/tour46.mjs
node tests/tour-browser.mjs
node tests/stream-browser.mjs
~~~

After a populated local service is running, run `npm run test:design`. The live browser tests expect particular source data, including historical disclosures and prior forecast cohorts. Set TEST_URL to the loopback service when using the existing local archive. Never point automated interaction tests at a shared account. The original raw datasets and private SQLite state are excluded from this repository.
