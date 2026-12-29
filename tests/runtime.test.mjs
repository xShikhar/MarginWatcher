import test from 'node:test'
import { EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import { MessageChannel } from 'node:worker_threads'
import { inference } from '../server/inference.mjs'
import { backgroundModel, serveBackground } from '../server/background-model.mjs'
import { currentLock, reviewArchive } from '../server/signal-agent.mjs'
import { pdfPages } from '../server/guidance.mjs'
import { period } from '../server/nse.mjs'
import { day } from '../server/signal-store.mjs'

test('A recorded quarter skips refitting only until the next eligible cutoff', () => {
  const end = '2026-09-30',
    target = period(end, 1)
  const cutoff = Date.parse(end) + 71 * day - 19800000 - 1
  const next = Date.parse(target) + 71 * day - 19800000 - 1
  const row = { end, target, cutoff, captured: cutoff + 1 }
  assert.equal(currentLock(row, cutoff), false)
  assert.equal(currentLock(row, cutoff + 100), true)
  assert.equal(currentLock(row, next - 1), true)
  assert.equal(currentLock(row, next), false)
  assert.equal(currentLock({ ...row, captured: null }, cutoff + 100), false)
  assert.equal(currentLock(undefined, next), false)
  const records = [-5, -4, -3, -2, -1, 0, 0, 1].map((offset, i) => ({
    end: period(end, offset),
    i,
  }))
  assert.deepEqual(
    reviewArchive(records, [row]).map((r) => r.i),
    [1, 5, 6],
  )
  assert.equal(records.length, 8)
})

function pdf(text) {
  const stream = 'BT /F 9 Tf 24 720 Td (' + text + ') Tj ET\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 800] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
  ]
  let body = '%PDF-1.4\n'
  const offsets = objects.map((value, i) => {
    const offset = body.length
    body += i + 1 + ' 0 obj\n' + value + '\nendobj\n'
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  const position = body.length
  body +=
    'xref\n0 6\n0000000000 65535 f \n' +
    offsets.join('') +
    'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n' +
    position +
    '\n%%EOF\n'
  return Buffer.from(body)
}
test('The patched PDF reader and analysis worker both retain text and page references', async () => {
  const text =
    'The quarterly operating margin fell as our input costs rose faster than the selling price.'
  const bytes = pdf(text)
  assert.deepEqual(await pdfPages(bytes), [text])
  const model = inference()
  const { port1, port2 } = new MessageChannel()
  try {
    const clips = await model.run({ mode: 'pdf', bytes })
    assert.deepEqual(clips, [{ body: text, page: 1 }])
    const task = {
      q: 'What caused the change in margin?',
      docs: [
        text,
        'Sales rose',
        'Demand growth',
        'Debt fell',
        'Input prices increased',
        'A new plant opened',
        'Raw materials',
      ].map((body, key) => ({ key, body })),
    }
    const direct = await model.run(task)
    serveBackground(port1, model)
    const remote = backgroundModel(port2)
    const [shared, live] = await Promise.all([remote.run(task), model.run(task)])
    assert.deepEqual(shared.passages, direct.passages)
    assert.deepEqual(live, direct)
  } finally {
    port2.close()
    port1.close()
    await model.close()
  }
})

test('A closed background channel releases pending work', async () => {
  const { port1, port2 } = new MessageChannel()
  try {
    const pending = backgroundModel(port2).run({ q: 'Test', docs: [] })
    port1.close()
    await assert.rejects(pending, /closed/)
  } finally {
    port2.close()
    port1.close()
  }
})

test('A replacement model initializes ahead of a full queue and shutdown settles waiting jobs', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const workers = []
  class TestWorker extends EventEmitter {
    constructor() {
      super()
      workers.push(this)
    }
    sent = []
    postMessage(job) {
      this.sent.push(job)
    }
    complete(data) {
      this.emit('message', { id: this.sent.at(-1).id, data })
    }
  }
  const model = inference(TestWorker)
  workers[0].complete(true)
  assert.ok(model.ready)
  workers[0].emit('exit')
  assert.equal(model.ready, false)
  const pending = Array.from({ length: 15 }, (_, i) => model.run({ q: String(i) }))
  const background = model.run({ q: 'report' }, true)
  await assert.rejects(model.run({ q: 'extra' }), /full/)
  t.mock.timers.tick(4000)
  const next = workers[1]
  assert.equal(next.sent[0].job.mode, 'index')
  next.complete(true)
  assert.ok(model.ready)
  for (let i = 0; i < 15; i++) {
    assert.equal(next.sent.at(-1).job.q, String(i))
    next.complete(i)
    assert.equal(await pending[i], i)
  }
  assert.equal(next.sent.at(-1).job.q, 'report')
  next.complete('ranked')
  assert.equal(await background, 'ranked')
  next.emit('exit')
  const waiting = assert.rejects(model.run({ q: 'last' }), /restarted/)
  await model.close()
  await waiting
  t.mock.timers.tick(5000)
  assert.equal(workers.length, 2)
})
