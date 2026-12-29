// One inference worker owns the weights. Background extraction sends only
// selected text passages, never a PDF, through a dedicated private port.
export function serveBackground(port, model) {
  port.on('message', async ({ id, q, docs }) => {
    try {
      const passages = []
      // Allow interactive work and live filings to run between small batches.
      for (let start = 0; start < docs.length; start += 3) {
        const result = await model.run({ q, docs: docs.slice(start, start + 3) }, true)
        passages.push(...result.passages)
      }
      port.postMessage({ id, passages: passages.sort((a, b) => b.score - a.score) })
    } catch {
      port.postMessage({ id, error: 'Document inference unavailable' })
    }
  })
  port.unref()
}

export function backgroundModel(port) {
  const pending = new Map()
  let sequence = 0,
    closed = false
  const finish = (id, error, passages) => {
    const task = pending.get(id)
    if (!task) return
    clearTimeout(task.timer)
    pending.delete(id)
    if (error) task.reject(new Error(error))
    else task.resolve({ passages })
  }
  port.on('message', ({ id, error, passages }) => finish(id, error, passages))
  port.on('close', () => {
    closed = true
    for (const id of pending.keys()) finish(id, 'Analysis channel closed')
  })
  return {
    run({ q, docs }) {
      if (closed) return Promise.reject(new Error('Analysis channel closed'))
      return new Promise((resolve, reject) => {
        const id = ++sequence
        const timer = setTimeout(() => finish(id, 'Document analysis timed out'), 120000)
        pending.set(id, { resolve, reject, timer })
        try {
          port.postMessage({ id, q, docs })
        } catch {
          finish(id, 'Document analysis unavailable')
        }
      })
    },
  }
}
