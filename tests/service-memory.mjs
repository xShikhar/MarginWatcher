// Pipe this script to Node inside the running Linux container over stdin.
// Read process counters only. Never inspect environment variables or application responses.
import { readFileSync, readdirSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { performance } from 'node:perf_hooks'
const read = (path) => readFileSync(path, 'utf8')
const pid = readdirSync('/proc').find((name) => {
  if (!/^\d+$/.test(name) || Number(name) === process.pid) return false
  try {
    const argv = read('/proc/' + name + '/cmdline').split('\0')
    return (
      /(^|\/)node$/.test(argv[0]) && argv.some((s) => /(^|\/)server\/(main|railway)\.mjs$/.test(s))
    )
  } catch {
    return false
  }
})
if (!pid) throw Error('Run inside the MarginWatch application container')
const n = Number(process.argv[2] || 90)
if (!Number.isInteger(n) || n < 1 || n > 1800) throw Error('Use a sample count between 1 and 1800')
const rss = [],
  latency = []
let failures = 0,
  peak = 0
for (let i = 0; i < n; i++) {
  const status = read('/proc/' + pid + '/status')
  const mb = (name) =>
    Math.round(Number(status.match(new RegExp('^' + name + ':\\s+(\\d+)', 'm'))?.[1]) / 1024)
  rss.push(mb('VmRSS'))
  peak = mb('VmHWM')
  const start = performance.now()
  try {
    const res = await fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/health/ready', {
      signal: AbortSignal.timeout(5000),
    })
    await res.arrayBuffer()
    if (res.ok) latency.push(Math.round(performance.now() - start))
    else failures++
  } catch {
    failures++
  }
  if (i % 10 === 0)
    console.log('sample', i + 1, 'resident MiB', rss.at(-1), 'process peak MiB', peak)
  if (i < n - 1) await wait(Math.max(0, 2000 - (performance.now() - start)))
}
function describe(list) {
  const sorted = list.slice().sort((a, b) => a - b)
  return {
    min: sorted[0],
    median: sorted[Math.floor(sorted.length / 2)],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted.at(-1),
  }
}
console.log(
  JSON.stringify({
    samples: n,
    residentMiB: describe(rss),
    processPeakMiB: peak,
    readyMs: describe(latency),
    failures,
  }),
)
if (failures) process.exitCode = 1
