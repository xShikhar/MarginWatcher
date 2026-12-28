import { spawn } from 'node:child_process'
import { writeFileSync, readFileSync, renameSync, unlinkSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isMainThread } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'

export function brokerSecret(dir) {
  const path = join(dir, '.upstox-analytics')
  try {
    return readFileSync(path, 'utf8').trim()
  } catch (e) {
    if (e.code === 'ENOENT') return ''
    throw e
  }
}
export async function verifyToken(token, http = fetch) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9._~+/=-]{20,8192}$/.test(token))
    throw Error('Expected one complete Analytics Token.')
  let status
  try {
    const r = await http('https://api.upstox.com/v3/feed/market-data-feed/authorize', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    status = r.status
    if (!r.ok) {
      await r.body?.cancel()
      throw Error()
    }
    const url = new URL((await r.json()).data.authorized_redirect_uri)
    if (
      url.protocol !== 'wss:' ||
      !url.hostname.endsWith('.upstox.com') ||
      url.username ||
      url.password ||
      url.port
    )
      throw Error()
  } catch {
    throw Error(
      status && status !== 200
        ? 'Upstox authorization failed (HTTP ' + status + ').'
        : 'Could not validate the Upstox feed. Existing settings were preserved.',
    )
  }
}
export async function configure(dir, action, input, http) {
  const file = join(dir, '.upstox-analytics')
  if (action === 'disconnect') {
    if (existsSync(file)) unlinkSync(file)
    return 'Local credential removed. To revoke the token, use Upstox Developer Apps.'
  }
  const token = action === 'status' ? brokerSecret(dir) : input
  if (!token && action === 'status')
    return 'No Analytics Token is configured. Daily prices and filing collection remain available.'
  await verifyToken(token, http)
  if (action === 'status')
    return 'Upstox accepted the V3 feed authorization. Check Alerts for current subscriptions during the trading session.'
  const temporary = file + '.' + randomUUID()
  writeFileSync(temporary, token, { mode: 0o600, flag: 'wx' })
  renameSync(temporary, file)
  return 'Upstox verified. MarginWatch will load the token within 15 seconds. See Alerts for feed status.'
}
async function hidden() {
  if (!process.stdin.isTTY || !process.stdin.setRawMode)
    throw Error('Open a local interactive terminal for the hidden token prompt.')
  process.stdout.write('Paste your read-only Upstox Analytics Token and press Enter (hidden). ')
  const stream = process.stdin
  let value = ''
  stream.setRawMode(true)
  stream.resume()
  try {
    for await (const bytes of stream.iterator({ destroyOnReturn: false })) {
      for (const ch of bytes.toString()) {
        if (ch === '\r' || ch === '\n') return value.trim()
        if (ch === '\u0003' || ch === '\u0004') throw Error('Cancelled.')
        if (ch === '\b' || ch === '\u007f') value = value.slice(0, -1)
        else if (ch >= ' ') value += ch
        if (value.length > 8192) throw Error('Input too long.')
      }
    }
    throw Error('Input interrupted.')
  } finally {
    stream.setRawMode(false)
    stream.pause()
    process.stdout.write('\n')
  }
}
async function main(action) {
  if (!['connect', 'status', 'disconnect'].includes(action))
    throw Error('Use npm run upstox, npm run upstox -- status or npm run upstox -- disconnect.')
  if (process.argv[3] === '--in-container') {
    if (process.env.MW_LOCAL_ONLY !== '1' || process.env.MW_STATE !== '/data')
      throw Error('This command is only for local Compose.')
    if (process.env.MW_UPSTOX_TOKEN) {
      if (action !== 'status')
        throw Error('Manage your existing MW_UPSTOX_TOKEN through the host secret settings.')
      await verifyToken(process.env.MW_UPSTOX_TOKEN)
      console.log('Host-provided token is authorised for Upstox V3.')
      return
    }
    let value = ''
    for await (const block of process.stdin) {
      value += block.toString()
      if (value.length > 8192) throw Error('Token too long.')
    }
    console.log(await configure('/data', action, value.trim()))
    return
  }
  const value = action === 'connect' ? await hidden() : ''
  // stdin only. Never put a token in process arguments, logs, or Compose variables.
  const child = spawn(
    'docker',
    [
      'compose',
      '-p',
      'marginwatch-app',
      'exec',
      '-T',
      'marginwatch',
      'node',
      'server/upstox-setup.mjs',
      action,
      '--in-container',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true },
  )
  child.stdin.on('error', () => {})
  child.stdin.end(value)
  await new Promise((resolve, reject) => {
    child.on('error', () => reject(Error('Docker is unavailable. Start Docker Desktop.')))
    child.on('close', (code) => {
      process.exitCode = code || 0
      resolve()
    })
  })
}
if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2] || 'connect').catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
}
