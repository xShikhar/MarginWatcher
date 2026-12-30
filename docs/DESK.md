# MarginWatch · Market desk

[Market](http://127.0.0.1:4173/#desk) screens official closes. [Terminal](http://127.0.0.1:4173/#terminal) follows private quotes and the order book. The two views share the browser watchlist. Save monitoring separately in [Alerts](http://127.0.0.1:4173/#alerts). [Setup and feed states](TERMINAL.md) · [Account isolation](../SECURITY.md)

## A three-minute analyst workflow

Open [Market](http://127.0.0.1:4173/#desk). Check the date under the heading. The status dot describes the BSE results and announcements feeds. The date identifies the latest verified BSE closing report available to this installation. A stock chart uses its own observed sessions.

1. Click **High volume** to narrow the list. Sort by relative volume, open a stock and inspect its price and share-volume chart. Drag the slider to a prior date. Check its existing financial statements and its most recent disclosures. The CSV export keeps the source links.
2. In **Ask AI**, choose the market scope and ask “Which stocks traded heavily but closed flat?” Another useful question is “Show high volume and margin pressure together”. Select a result to verify it. Enter an exact ticker or a six-digit BSE code to review one security. For filing calculations choose the original watchlist or a company statement in the dropdown.
3. Use the star to follow a security for market disclosures. **Signals** sets browser-local volume and price thresholds and highlights watched firms meeting any rule. These screens recalculate on a new closing file or reconciled statement. To enable desktop notifications for followed disclosures and all new checked earnings, use [Results](http://127.0.0.1:4173/#results). Keep that browser tab running. Signals do not send trades.
4. In [Disclosures](http://127.0.0.1:4173/#wire), click **Mark current feed as seen** when finished reviewing the wire. On your next visit choose **New only**. The checkpoint covers the whole exchange feed, even if a filter is active. This finds documents added after the checkpoint regardless of their original publication date. Search by company or topic. Use **AI search** for questions such as “Which firms changed senior management?” Click the PDF to verify the original wording.
5. Open [Apollo Tyres](http://127.0.0.1:4173/#desk/500877) and move its cost slider. The result shows the effect of an increase in the selected operating expense with unchanged selling prices and volumes. An operating margin scenario is not a share-price forecast. The linked company analysis provides the full breakdown and pricing simulator.
6. **Add holding** saves an optional long position in this browser. [Holdings](http://127.0.0.1:4173/#book) calculates market value, weights, daily P&L and unrealized P&L at the official closing price. Open the ticker to edit or remove it. Quantities and costs are stored in localStorage without encryption. Avoid entering sensitive data on shared devices. Clearing site data deletes local entries. CSV exports may contain personal financial information.

7. From a stock, choose **Open terminal** to compare its last trade with the bid, ask and recent disclosures. Check the timestamp before drawing conclusions. The Terminal position view uses the displayed quote when available. The Holdings screen uses the official close, so the two values can differ.

## Historical checks on this installation

The 24 December 2026 [official BSE equity closing file](https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_20261224_F_0000.CSV) produced 4,279 eligible rows. The historical import covered 90,744 rows across 21 sessions from 26 November through 24 December. Of the latest 4,279 rows, 1,702 advanced, 2,412 declined and 165 were flat at displayed precision. At default thresholds, 191 passed the high-volume screen, including 49 with an absolute close move below 1%. A separate Python calculation on the local price records reproduced both counts.

Apollo Tyres closed at ₹440.00 against a prior close of ₹439.80. A volume of 1,024,382 shares was 21.34 times its median over the preceding 20 sessions. The September statement showed revenue growth of 16.65% and a decline of 3.37 percentage points in the margin proxy. These are observations from different periods. They do not identify a cause for that day's trading activity.

The original comparison group contains 12 companies. Seven showed rising sales and a declining year-over-year margin in that snapshot. A stock can have a market record without any qualifying financial statement. There is no assumption that financials exist for every priced stock.

The installation also imported 589 distinct company-document links from the previously captured 26 December BSE feed and six more from the subsequent feed. Historical items are labeled Archive. Counts change with new publications. A clean install collects currently available announcements, so it cannot reproduce an expired feed window. The source package excludes the local databases, credentials and browser holdings.

## Live sources and operating limits

| Source | Update and coverage |
|---|---|
| [BSE corporate announcements](https://www.bseindia.com/data/xml/announcements.xml) | Poll every 90 seconds by default. Capture supported BSE PDF links, names, codes, descriptions and available publication times. Deduplicate by code and document URL. Only selected earnings PDFs enter the text extraction queue. |
| [BSE financial results](https://www.bseindia.com/Data/XML/FinancialResultsFeed.aspx) | Separate polling and validation. See LIVE.md for XBRL fields, the profit definition, review cases and revision handling. |
| [BSE equity Bhav Copy](https://www.bseindia.com/markets/MarketInfo/BhavCopy.aspx) | Look for the official weekday final CSV after 16:00 IST. Backfill up to 21 eligible sessions from a 43-calendar-day window. Missing or malformed files are retried. A holiday, site outage or special weekend session can create a gap. Source URLs and digest prefixes appear under Data coverage. |
| [Upstox market feed V3](https://upstox.com/developer/api-documentation/v3/get-market-data-feed/) | Optional private WebSocket with lightweight trade updates and full depth for recently focused Terminal stocks. Snapshot requests provide a fallback. Market keeps eligible trades separate from official closes. |

No credentials are required for the default local demo. Start it with **docker compose -p marginwatch-app up --build --detach --wait**. Open [health](http://127.0.0.1:4173/api/v1/live) to see separate source success times, errors, counts, model readiness, market-session coverage and broker availability. The desk fills progressively on a fresh volume. A fully powered-off host cannot collect notices. Use one continuously running service with a persistent /data mount for unattended monitoring. Stop the service and back up the entire volume before moving hosts.

See [intraday configuration](TERMINAL.md#optional-private-feed) and [account isolation](../SECURITY.md). The server uses only an authorised token and automatically drops stale trades. No broker token is packaged.

A local application is not a public data distribution license. Review exchange, broker and research data terms before wider use. See README.md for research licenses and ARCHITECTURE.md for hosting considerations.

## Calculations and limitations

- The trading universe uses BSE CM records marked STK with an INE identifier and series A, B, X, XT, T, Z, M, MT, MS or TS. Records need positive prices, previous close, volume, value and trade counts with consistent high and low. Invalid numbers, duplicate identifiers, wrong dates or very small files cannot silently replace the last trusted close.
- Price change uses the official previous-close field. The market median covers the eligible traded rows. Return differences are in percentage points. Charts are unadjusted for corporate actions. Holding P&L assumes constant shares between closes and excludes fees, dividends and taxes. An absent or changed ISIN excludes that position from totals and shows a warning.
- Relative volume is share volume divided by the median across up to 20 preceding traded observations for that code and ISIN. A minimum of five is required. High volume defaults to 2× and big moves to 3% in absolute terms. Both require at least ₹1 crore of traded value and 100 trades. Displayed ratios and percentage changes use two decimals. The market analyst's quick screens use fixed thresholds. The Signals control customizes the desk.
- The robust volume score is 0.67449 times the deviation of log volume from the historical median log volume, divided by its median absolute deviation. It requires at least 15 valid prior observations and nonzero dispersion. An outlier can result from a large block transaction, a corporate action or a thin market.
- The margin screen uses the latest locally available year-over-year comparison per stock, preferring consolidated statements. The first full observed session after a notice uses a regular 09:15 IST open. Intraday announcements therefore map to a later session. A missing report or thin trading can extend the interval.
- MiniLM ranks English questions and text passages on the server. The wire search shortlists up to 32 descriptions from up to 1,500 recent eligible documents before semantic reranking. It can miss notices or return irrelevant matches. Topic labels use keyword rules. Amounts, rankings and percentages come from explicit calculations. No text generation, broker order placement or return prediction is involved.

## Verification

Run **npm ci**, **npm run build** and **npm test**. Then run **node tests/stream-browser.mjs** with Chrome installed to rehearse a filing, duplicate, correction, invalid report and two sequential disclosures in an isolated application. No synthetic document enters the deployed archive.

With the populated service running, use **npm run test:desk**, **npm run test:live** and **npm run test:browser** with TEST_URL pointing to the local server. The desk walkthrough uses the release snapshot and a temporary browser profile. Its sample names and expected topics may differ after later exchange sessions. The historical and financial checks are described in the other guides.
