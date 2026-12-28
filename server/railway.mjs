import { accessSync, chownSync, constants, lstatSync } from 'node:fs'
if (process.env.RAILWAY_VOLUME_MOUNT_PATH !== '/data' || !lstatSync('/data').isDirectory())
  throw Error('Mount a persistent volume at /data before starting the cloud service')
if (!process.env.MW_USERS_JSON) throw Error('Configure MW_USERS_JSON as a private service secret')
if (process.getuid() === 0) {
  // The official Debian Node image assigns UID/GID 1000 to node.
  chownSync('/data', 1000, 1000)
  process.setgroups([])
  process.setgid('node')
  process.setuid('node')
}
if (process.getuid() === 0) throw Error('Unable to drop root privileges')
accessSync('/data', constants.R_OK | constants.W_OK)
Object.assign(process.env, {
  MW_STATE: '/data',
  MW_REQUIRE_AUTH: '1',
  MW_LOCAL_ONLY: '0',
  HOST: '0.0.0.0',
})
await import('./main.mjs')
