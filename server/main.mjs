import { buildApp } from './api.mjs'
const dev = process.argv.includes('--dev')
const app = await buildApp({ serve: !dev, logger: true, live: process.env.MW_LIVE !== 'off' })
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
