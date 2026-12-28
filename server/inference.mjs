import { Worker } from 'node:worker_threads'
export function inference() {
  let worker,
    ready = false,
    sequence = 0,
    closed = false,
    busy = false,
    restart
  const queue = []
  function dispatch() {
    if (busy || !queue.length || closed || !worker) return
    const request = queue[0]
    busy = true
    request.timer = setTimeout(
      () => {
        worker?.terminate()
      },
      request.job.mode === 'pdf' ? 22000 : 45000,
    )
    worker.postMessage({ id: request.id, job: request.job })
  }
  function run(job) {
    return new Promise((resolve, reject) => {
      if (queue.length >= 15 || closed) return reject(Error('The local analysis queue is full'))
      queue.push({ id: ++sequence, job, resolve, reject })
      dispatch()
    })
  }
  function start() {
    worker = new Worker(new URL('./brain.mjs', import.meta.url), {
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 360 },
    })
    worker.on('message', ({ id, data, error }) => {
      if (queue[0]?.id !== id) return
      busy = false
      const job = queue.shift()
      clearTimeout(job.timer)
      if (error) job.reject(Error(error))
      else job.resolve(data)
      dispatch()
    })
    worker.on('error', (e) => console.error('Analysis worker', e.message))
    worker.on('exit', () => {
      ready = false
      busy = false
      worker = null
      for (const r of queue.splice(0)) {
        clearTimeout(r.timer)
        r.reject(Error('Analysis worker restarted'))
      }
      if (!closed) restart = setTimeout(start, 4000)
    })
    run({ mode: 'index' })
      .then(() => (ready = true))
      .catch((e) => console.error('MiniLM unavailable', e.message))
  }
  start()
  return {
    run,
    get ready() {
      return ready
    },
    async close() {
      closed = true
      clearTimeout(restart)
      await worker?.terminate()
    },
  }
}
