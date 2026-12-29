import { buildApp } from './api.mjs'
import { publicHost } from './vault.mjs'
import { readFileSync } from 'node:fs'
const dev = process.argv.includes('--dev')
function secret(name) {
  const path = process.env[name + '_FILE']
  const value = process.env[name]
  delete process.env[name + '_FILE']
  delete process.env[name]
  if (!path) return value
  if (value) throw Error('Configure only one source for ' + name)
  const text = readFileSync(path, 'utf8').trim()
  if (!text) throw Error('Empty secret file for ' + name)
  return text
}
// Prevent credentials from being copied into every worker's environment.
async function launch() {
  const raw = secret('MW_USERS_JSON'),
    token = secret('MW_UPSTOX_TOKEN')
  let users
  if (raw) {
    try {
      users = JSON.parse(raw)
    } catch {
      throw Error('Invalid MW_USERS_JSON')
    }
  }
  if (publicHost() && !process.env.MW_PUBLIC_ORIGIN)
    throw Error('Configure MW_PUBLIC_ORIGIN for public deployment')
  return buildApp({
    serve: !dev,
    logger: true,
    auth: { users },
    live: process.env.MW_LIVE === 'off' ? false : { token },
  })
}
process.umask(0o077)
const app = await launch()
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 4173)
await app.listen({ port, host })
let ui
if (dev) {
  const { createServer } = await import('vite')
  ui = await createServer({
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': 'http://127.0.0.1:' + port },
    },
  })
  await ui.listen()
  ui.printUrls()
}
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, async () => {
    await ui?.close()
    await app.close()
  })
