import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { publicHost } from './vault.mjs'

// Only the offsets reside in memory. Serve individual verified icons from disk.
async function loadPack(file) {
  const handle = await open(file, 'r')
  try {
    const size = Buffer.alloc(4)
    await handle.read(size, 0, 4, 0)
    const n = size.readUInt32BE()
    if (n < 2 || n > 500000) throw Error('Invalid mark index')
    const buf = Buffer.alloc(n)
    await handle.read(buf, 0, n, 4)
    return { handle, index: JSON.parse(buf.toString('utf8')), base: n + 4 }
  } catch (e) {
    await handle.close()
    throw e
  }
}
export function mountMarks(app, home) {
  const local = process.env.MW_LOCAL_ONLY === '1' && !publicHost() && home === '/data'
  let pack,
    retry = 0
  app.addHook('onClose', async () => {
    await (await pack)?.handle.close()
  })
  app.get('/api/v1/mark/:isin', { config: { compress: false } }, async (req, res) => {
    const isin = req.params.isin
    if (!local || !/^IN[A-Z0-9]{9}[0-9]$/.test(isin)) return res.code(204).send()
    if (!pack && Date.now() >= retry) {
      pack = loadPack(join(home, 'issuer-marks.pack')).catch(() => {
        retry = Date.now() + 30000
        pack = undefined
      })
    }
    const loaded = await pack
    const [offset, size] = loaded?.index?.[isin] ?? []
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > 100000
    )
      return res.code(204).send()
    const bytes = Buffer.alloc(size)
    const { bytesRead } = await loaded.handle.read(bytes, 0, size, loaded.base + offset)
    if (bytesRead !== size) return res.code(204).send()
    return res
      .header('cache-control', 'private, max-age=604800')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('x-content-type-options', 'nosniff')
      .type('image/svg+xml')
      .send(bytes)
  })
}
