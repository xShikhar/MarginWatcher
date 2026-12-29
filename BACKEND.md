# Backend memory and live checks · 4.8

## What was using memory

The existing local Docker service showed 1.371 GiB in Docker and a Node resident set of 1,438 MiB in a separate process reading. A short profiling run of the original version showed why usage varied. On archive publication, the worker's JS heap reached about 224 MiB. Scoring used about 187 MiB, the HTTP process's main thread grew from about 97 to 196 MiB, and two workers loaded the same MiniLM model. These samples occurred at different times. [Node memory accounting](https://nodejs.org/docs/latest-v24.x/api/process.html#processmemoryusage) reports RSS across the process, so adding worker RSS values would count the same memory multiple times.

- A single worker now loads the model. Report parsing stays off the request thread. Background analysis yields to user queries and new filings every three passages. The restart path reserves a slot for loading the model even with a full queue.
- The archive and ledger release superseded data. Only the two quarters needed to compare costs stay in the signal review cache. The full archive remains available for training, historical research and settlement.
- The scoring cycle still runs every three minutes. If the current forecast has been recorded, the service continues to collect evidence and settle results, skipping only a refit whose output could no longer change the recorded ranking. A new fit becomes eligible at the next cutoff. The 90-second Compose polling interval and live event stream remain enabled.
- The Debian container uses fewer allocator arenas, returns large buffers sooner and reduces young-generation allocation. The service does not force garbage collection or impose a smaller process memory limit.

## Local measurements

The live archive exceeded 21,700 validated statements and was still growing. These samples are from the optimized production image during live collection, before the additional restart recovery fix. Each observation reads Linux process counters and requests the readiness route from inside the container.

| Window | Samples every 2 s | Median RSS | 95th percentile RSS | Process peak since startup | Readiness p95 | Failed checks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | 105 | 705 MiB | 916 MiB | 964 MiB | 10 ms | 0 |
| Follow-up | 135 | 745 MiB | 954 MiB | 1,045 MiB | 6 ms | 0 |

The earlier 1,438 MiB measurement is a single observation. The numbers describe this local workload and cannot predict memory use during a first import, a new quarter's training, unusually large filings or many concurrent users. Readiness measures server responsiveness only. Docker also accounts for other processes and some file and kernel memory. Allow burst headroom when sizing the host.

The before/after check compared all 694 issuer codes, capture timestamps, target periods, risk ranks and risk scores. All matched. Live collection continued to advance. Browser tests separately rehearsed a new filing and its correction using controlled data. The deployment checks used temporary accounts and no real broker credentials.

## Reproduce in PowerShell

Run this against a running Linux Compose service with your own data volume. Use the same Compose project name that started the service.

```powershell
Get-Content -Raw tests/service-memory.mjs | docker compose -p marginwatch-app exec -T marginwatch node --input-type=module - 105
npm test
node tests/stream-browser.mjs
```

The measurement reads RSS and the process high-water mark from /proc. It leaves the archive, workers and collection schedule alone. For a controlled comparison use separate copies of the same volume, identical traffic and enough time to include multiple release and collection cycles. See [deployment security](SECURITY.md) before enabling a public host.
