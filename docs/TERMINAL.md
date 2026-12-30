# MarginWatch · Personal terminal

In 4.11, open **More → Terminal** when the personal feed is enabled. The daily history view remains at [Terminal](http://127.0.0.1:4173/#terminal). The private feed is disabled on public hosts and in authenticated workspaces. The earnings review is the primary workflow.

[Open the local terminal](http://127.0.0.1:4173/#terminal) · [Market scanner](DESK.md) · [Architecture](ARCHITECTURE.md) · [Security](../SECURITY.md)

Use **Market** to scan daily BSE closes. Use **Terminal** to follow one stock, inspect liquidity and put a price move alongside disclosures and earnings. **Alerts** manages persistent monitoring. Nothing on these screens places an order.

## Start locally

Run commands in the repository root with Docker Desktop running Linux containers. Keep the same Compose project name to reuse the existing private volume.

~~~sh
docker compose -p marginwatch-app up --build --detach --wait
docker compose -p marginwatch-app ps
~~~

Open [Terminal](http://127.0.0.1:4173/#terminal). A new volume needs its first eligible BSE closing file before the stock selector can work. Without private quotes, the terminal uses daily BSE history. [Readiness](http://127.0.0.1:4173/health/ready) checks the packaged data. Check [Alerts](http://127.0.0.1:4173/#alerts) for actual feed status.

### Optional private feed

With Node and npm available on the host, run `npm run upstox -- status` first. If a token is already authorised, skip setup. Otherwise run `npm run upstox` and paste your personal [Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/) into the hidden local prompt. On Windows, `npm.cmd` works in PowerShell. Keep the token out of command arguments, screenshots, Git and chat.

The helper targets the local Compose service. It stores the credential in the private volume after successful authorisation. Allow about 15 seconds for detection. A host-configured credential takes precedence. See [credential handling](../SECURITY.md) for hosted environments. To remove a helper-managed credential, run `npm run upstox -- disconnect`. Revoke it in the provider account to invalidate it there.

### Optional company marks

With Python 3 available, run `npm run icons` once for the local volume. The [installer](../tools/install-marks.py) verifies a pinned [issuer archive](https://github.com/shareperks/indian-listed-company-logos), checks SVG content and stores a pack indexed by ISIN. No watchlist goes to the logo source. The browser requests individual marks near the viewport. Initials remain visible where no verified match exists. A missing pack can take 30 seconds to be detected after installation. Restart the service after replacing an existing pack.

## Follow a stock

1. Press **/** to search by name, symbol or BSE code. Press **Enter** to open the first result. Outside a text field, **↑** and **↓** move through saved stocks. The star changes the browser list. Save rules separately in Alerts for server monitoring.
2. Compare the last trade time with the depth update time. A bid can move without a trade. The spread is the best ask minus the best bid. Basis points use the midpoint as the denominator. The buy and sell percentages use reported total quantities, which can extend beyond the five displayed levels.
3. Switch **Depth** to **Trades** to see up to 12 recent samples for this stock. Several executions can share a feed update. The list cannot reconstruct a complete exchange tape.
4. Use candles or the area chart, zoom and inspect individual bars. **EMA 20** uses closing values. **VWAP** estimates the session average from intraday bars and volume. A dash means volume has not arrived. A daily preview is explicitly labelled and CSV export waits for the requested interval.
5. Open **Plan** below the chart. For a hypothetical long at ₹100 with a ₹95 stop, ₹110 target, ₹350 risk budget and ₹10,000 cash limit, the risk limit permits 70 shares and the cash limit permits 100. The planner uses 70 shares, implying ₹7,000 of capital, ₹350 of risk and ₹700 of potential reward at those exact fills. It excludes fees, slippage and leverage. The entry stays fixed until you edit it or choose **Use last price**. Changing stocks clears the plan.
6. Compare **Filings**, **News** and **Ratios** below the chart. Filings come from the local disclosure archive. News and company-versus-sector ratios load on demand from the private feed. They can be missing independently. Check the source and reporting period before interpreting a comparison.

## Understand freshness

| What you see | What it means |
| --- | --- |
| Daily closes | The private feed is unavailable for this workspace. Check the date on the BSE data. |
| Live | The exchange reports a normal open session and a recent trade is available. The app accepts trades up to two minutes old. Check the last trade timestamp. |
| Streaming | A recent detailed order book is available. A separate snapshot can arrive while trade prices continue to stream. |
| Market closed or last snapshot | The displayed values may be historical. A successful token check alone cannot establish that prices are moving. |
| Daily history preview | After a 300 ms wait, the app can show local BSE bars until the requested history arrives. If history fails, the fallback is labelled. |

The socket runs in the regular weekday window from 09:15 through 15:30 IST. Holidays and special sessions can differ. During trading, the terminal normally rechecks the board about every six seconds and chart history about every 35 seconds. News and ratio requests have separate server caches. A lack of new trades, a provider delay or a sleeping computer can interrupt updates.

## Verify a release

Run `npm ci`, `npm run build` and `npm test` for a local checkout. With Chrome and a populated, connected service, run `npm run test:terminal` to exercise the dashboard in a temporary profile. During a normal open session, with icons installed, PowerShell users can also run the following in the same shell.

~~~powershell
$env:TEST_OPEN_SESSION = '1'
try { npm.cmd run test:terminal } finally { Remove-Item Env:TEST_OPEN_SESSION }
~~~

The extra check waits for private depth, index events and a rendered mark. Ordinary GitHub CI uses a clean service without a personal credential. It cannot certify live delivery. Keep real quotes, exports, screenshots, the icon pack and volume backups private.
