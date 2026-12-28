import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, project, sequential, csv, defaults } from '../src/finance.ts'
import { readFileSync } from 'node:fs'
const rows = JSON.parse(readFileSync(new URL('../research/results/companies.json', import.meta.url)))
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, String(a) + ' vs ' + b)
test('every annual and sequential margin and profit bridge closes', () => {
  for (const raw of rows)
    for (const r of [raw, sequential(raw)]) {
      approx(r.change_pp, r.selected_pp + r.remaining_pp)
      approx(r.profit - r.prev_profit, r.selected_effect + r.remaining_effect + r.sales_effect)
      approx(r.prev_profit, r.prev_sales - r.prev_driver - r.prev_rest)
    }
})
test('Apollo shock and repricing thresholds', () => {
  const r = rows.find((r) => r.symbol === 'APOLLOTYRE')
  const z = project(r, defaults)
  approx(z.keepProfit, 3.99222812)
  approx(z.keepMargin, 4.24514968)
  approx(z.delta, -52.70815)
  approx(z.cost, 212.07115)
  approx(z.margin, 5.19255829)
  assert.equal(project(r, [5, 100, 3, 3]).keepProfit, null)
  assert.equal(project(r, [5, 0, 3, 3]).keepMargin, 0)
  assert.equal(project(r, [10, 50, 1, 3]).cost, z.cost)
})
test('both pricing targets satisfy their equations even under losses', () => {
  for (const r of rows)
    for (const t of [0, 1, 2]) {
      const z = project(r, [11, 60, t, 0])
      approx(project(r, [11, 60, t, z.keepMargin]).margin, r.margin)
      approx(project(r, [11, 60, t, z.keepProfit]).delta, 0)
    }
})
test('private inputs reject incomplete and impossible totals', () => {
  assert.throws(() => compare([]))
  assert.throws(() => compare([1, 5, 6, 4, 100, 50, 4, 20]))
  assert.throws(() => compare([1, 5, 1, 4, 100, 50, 4, NaN]))
  approx(compare([100, 80, 3, 23, 120, 100, 4, 50]).margin, 23)
})
test('exports quote fields and guard spreadsheet expressions', () => {
  assert.ok(csv([['=23', 'a,"b"', 'a\nb', -4]]).includes('"\'=23","a,""b""","a\nb","-4"'))
})
