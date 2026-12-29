import { Worker } from 'node:worker_threads'
export function inference(WorkerType = Worker) {
  let worker,
    ready = false,
    sequence = 0,
    closed = false,
    busy = false,
    restart
  const queue = []
  const background = []
  function dispatch() {
    if (busy || closed || !worker) return
    if (!queue.length && background.length) queue.push(background.shift())
    if (!queue.length) return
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
  function run(job, lowPriority = false) {
    return new Promise((resolve, reject) => {
      if (closed || (lowPriority ? background.length >= 2 : queue.length >= 15))
        return reject(Error('The local analysis queue is full'))
      const target = lowPriority ? background : queue
      target.push({ id: ++sequence, job, resolve, reject })
      dispatch()
    })
  }
  function releasePending() {
    for (const r of [...queue.splice(0), ...background.splice(0)]) {
      clearTimeout(r.timer)
      r.reject(Error('Analysis worker restarted'))
    }
  }
  function start() {
    worker = new WorkerType(new URL('./brain.mjs', import.meta.url), {
      execArgv: [],
      env: {},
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
      releasePending()
      if (!closed) restart = setTimeout(start, 4000)
    })
    // During restart the waiting queue can fill before a worker exists.
    // Initialization always gets its own slot ahead of all waiting jobs.
    queue.unshift({
      id: ++sequence,
      job: { mode: 'index' },
      resolve: () => (ready = true),
      reject: (e) => {
        if (!closed) console.error('MiniLM unavailable', e.message)
      },
    })
    dispatch()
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
      releasePending()
      await worker?.terminate()
    },
  }
}
