# Backend memory and live checks

## Terminal delivery · 4.10

The market service reuses one socket as symbols change. The UI updates the current candle in place, keeps up to six recent responses per mounted feed hook and loads only nearby issuer marks. See [architecture](ARCHITECTURE.md#terminal-and-market-data) and [verification steps](TERMINAL.md#verify-a-release).

On 30 December 2026 a temporary Chrome profile ran a 200-stock list against the local Docker service during the regular session. In one 22-second steady window it received 108 update batches, including changes for 96 different equities and five indices. Other rows could retain earlier prices. The following timings use the same window.

| Measurement | Median | 95th percentile |
| --- | ---: | ---: |
| Server dispatch to next browser animation frame | 3 ms | 5 ms |
| Detailed feed timestamp to browser receipt | 87 ms | 180 ms |

The first measure starts after the 150 ms batching window. The second includes network delivery and batching and depends on clock alignment. Neither measures order execution or guarantees a painted frame. Startup was more variable. One earlier 200-stock run took 5.3 seconds to display the first chart. The release added a labelled daily preview for slow history requests. A repeat loaded the requested chart in about 1.1 seconds. These were separate observations under changing network conditions.

The installed pack matched 2,595 of the 4,290 listings in the 29 December closing file by ISIN. Its index occupied 92,129 bytes on disk and the whole pack occupied 5,363,670 bytes. The test page kept 12 image elements attached after scrolling through 200 rows. These sizes describe files and DOM elements. Browser memory also includes decoded images, chart state and caches.

## Earlier backend study · 4.8

### What was using memory

The existing local Docker service showed 1.371 GiB in Docker and a Node resident set of 1,438 MiB in a separate process reading. A short profiling run of the original version showed why usage varied. On archive publication, the worker's JS heap reached about 224 MiB. Scoring used about 187 MiB, the HTTP process's main thread grew from about 97 to 196 MiB, and two workers loaded the same MiniLM model. These samples occurred at different times. [Node memory accounting](https://nodejs.org/docs/latest-v24.x/api/process.html#processmemoryusage) reports RSS across the process, so adding worker RSS values would count the same memory multiple times.

- A single worker now loads the model. Report parsing stays off the request thread. Background analysis yields to user queries and new filings every three passages. The restart path reserves a slot for loading the model even with a full queue.
- The archive and ledger release superseded data. Only the two quarters needed to compare costs stay in the signal review cache. The full archive remains available for training, historical research and settlement.
- The scoring cycle still runs every three minutes. If the current forecast has been recorded, the service continues to collect evidence and settle results, skipping only a refit whose output could no longer change the recorded ranking. A new fit becomes eligible at the next cutoff. The 90-second Compose polling interval and live event stream remain enabled.
- The Debian container uses fewer allocator arenas, returns large buffers sooner and reduces young-generation allocation. The service does not force garbage collection or impose a smaller process memory limit.

### Local measurements

The live archive exceeded 21,700 validated statements and was still growing. These samples are from the optimized production image during live collection, before the additional restart recovery fix. Each observation reads Linux process counters and requests the readiness route from inside the container.

| Window | Samples every 2 s | Median RSS | 95th percentile RSS | Process peak since startup | Readiness p95 | Failed checks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | 105 | 705 MiB | 916 MiB | 964 MiB | 10 ms | 0 |
| Follow-up | 135 | 745 MiB | 954 MiB | 1,045 MiB | 6 ms | 0 |

The earlier 1,438 MiB measurement is a single observation. The numbers describe this local workload and cannot predict memory use during a first import, a new quarter's training, unusually large filings or many concurrent users. Readiness measures server responsiveness only. Docker also accounts for other processes and some file and kernel memory. Allow burst headroom when sizing the host.

The before/after check compared all 694 issuer codes, capture timestamps, target periods, risk ranks and risk scores. All matched. Live collection continued to advance. Browser tests separately rehearsed a new filing and its correction using controlled data. The deployment checks used temporary accounts and no real broker credentials.

### Reproduce in PowerShell

Run this against a running Linux Compose service with your own data volume. Use the same Compose project name that started the service.

```powershell
Get-Content -Raw tests/service-memory.mjs | docker compose -p marginwatch-app exec -T marginwatch node --input-type=module - 105
npm test
node tests/stream-browser.mjs
```

The measurement reads RSS and the process high-water mark from /proc. It leaves the archive, workers and collection schedule alone. For a controlled comparison use separate copies of the same volume, identical traffic and enough time to include multiple release and collection cycles. See [deployment security](../SECURITY.md) before enabling a public host.
