import { parentPort } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { Tokenizer } from '@huggingface/tokenizers'
import * as ort from 'onnxruntime-web'
import { digest } from './exchange.mjs'
const files = [
  ['minilm.onnx', 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1'],
  ['tokenizer.json', 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0'],
]
const dictionary = {
  pressure:
    'Which companies saw revenue grow but profit margins shrink? falling profitability despite sales growth margin compression squeeze',
  profit:
    'What is the latest operating profit margin and net profit? profit as a share of revenue earnings operating losses',
  revenue: 'How much revenue and sales turnover did the company report? top line growth sales income',
  costs:
    'Which costs expenses consume sales? raw materials employee staff salaries wages fuel and operating cost breakdown',
  pricing:
    'How much should we raise selling prices to offset a cost increase? pricing power price hikes pass through and preserve profit',
  finance: 'What are the finance costs, interest on borrowings and debt expenses?',
  change:
    'Why did operating margins change? cost drivers behind the year over year decline or improvement and differences in expense shares',
  exceptions: 'Any unusual one time charges write downs impairment exceptional items before tax?',
  notes:
    'What did management say in the earnings call documents? transcript, outlook, guidance, demand, forecasts, capital expenditure commentary discussion',
}
async function prepare() {
  const [weights, vocabulary] = files.map(([file, sha]) => {
    const buf = readFileSync(new URL('../model/' + file, import.meta.url))
    if (digest(buf) !== sha) throw Error('Model checksum mismatch')
    return buf
  })
  const tok = new Tokenizer(JSON.parse(vocabulary), { do_lower_case: true })
  ort.env.wasm.numThreads = 1
  const engine = await ort.InferenceSession.create(weights, { executionProviders: ['wasm'] })
  const memo = new Map()
  async function vector(t, save = true) {
    if (save && memo.has(t)) return memo.get(t)
    const { ids } = tok.encode(t.slice(0, 900))
    const words = ids.length <= 144 ? ids : [...ids.slice(0, 143), 102]
    const tensor = (arr) => new ort.Tensor('int64', BigInt64Array.from(arr, BigInt), [1, words.length])
    const input = {
      input_ids: tensor(words),
      attention_mask: tensor(words.map(() => 1)),
      token_type_ids: tensor(words.map(() => 0)),
    }
    const result = await engine.run(input)
    const hidden = result.last_hidden_state
    const arr = new Float32Array(384)
    for (let i = 0; i < hidden.data.length; i++) arr[i % 384] += hidden.data[i]
    const norm = Math.hypot(...arr)
    const v = arr.map((x) => x / norm)
    if (save) {
      if (memo.size >= 1800) memo.delete(memo.keys().next().value)
      memo.set(t, v)
    }
    return v
  }
  const intents = Object.entries(dictionary).map(([key, body]) => ({ key, body }))
  const rank = async (query, items) => {
    const result = []
    for (const { key, body } of items) {
      const doc = await vector(body)
      result.push({ key, score: query.reduce((sum, x, i) => sum + x * doc[i], 0) })
    }
    return result.sort((a, b) => b.score - a.score)
  }
  await vector('MarginWatch analyst')
  return async ({ q, docs }) => {
    const v = await vector(q, false)
    const labels = await rank(v, intents)
    return { labels, passages: await rank(v, docs) }
  }
}
async function extract(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    verbosity: 0,
    useSystemFonts: false,
    stopAtErrors: false,
    disableFontFace: true,
  })
  const output = []
  try {
    const pdf = await task.promise
    for (let page = 1; page <= Math.min(pdf.numPages, 40) && output.length < 100; page++) {
      const text = (await (await pdf.getPage(page)).getTextContent()).items
        .map((x) => x.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
      for (const s of text.split(/(?<=[.?!])\s+(?=[A-Z₹0-9])/)) {
        if (
          s.length < 65 ||
          s.length > 660 ||
          s.replace(/[^A-Za-z]/g, '').length / s.length < 0.53 ||
          !/\b(margin|gross|profit|expense|sales|price|pricing|demand|outlook|cost|capacity|debt|impairment|guidance|inventory|growth|inflation|revenue|tariffs|rubber|commodity|input|earnings|realisation|volume|capex|wages|fuel|EBITDA|tax)\b/i.test(
            s,
          )
        )
          continue
        output.push({ page, body: s })
        if (output.length === 100) break
      }
    }
  } finally {
    await task.destroy()
  }
  return output
}
let model
parentPort.on('message', async ({ id, job }) => {
  try {
    if (job.mode === 'index') model = await prepare()
    const data =
      job.mode === 'index' ? true : job.mode === 'pdf' ? await extract(job.bytes) : await model(job)
    parentPort.postMessage({ id, data })
  } catch (e) {
    parentPort.postMessage({ id, error: e.message.slice(0, 150) })
  }
})
