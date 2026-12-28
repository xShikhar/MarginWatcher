import { Download, BookOpen } from 'lucide-react'
import { Comparison, State, useData } from './common'
import { pct, fmt, type Snapshot, type Stats } from './finance'
type Evidence = {
  coverage: Record<string, { rows: number; names: number }> & { continuous_eight: number }
  training: number
  test: number
  experiments: { firms: number; base_pct: number }[]
  sectors: number
  cost_pairs: number
  prior_only: {
    cases: number
    missing: number
    reviewed: number
    unknown: number
    precision_min: number
    precision_max: number
  }[]
  sensitivity: { precision_pct: number; n: number }[]
  totals: Stats[]
  small: Stats[]
}
export default function Research({ snapshot }: { snapshot: Snapshot }) {
  const state = useData<Evidence>('evidence'),
    d = state.data
  if (!d) return <State {...state} />
  const c = d.coverage,
    m = d.prior_only[0]
  return (
    <div className="report research">
      <div className="eyebrow">
        <BookOpen /> Data & methodology
      </div>
      <div className="row spread">
        <h1>Research notes</h1>
        <a className="button" href="/api/v1/offline" download>
          <Download /> Classic offline dashboard
        </a>
      </div>
      <p>
        Two separate datasets support the cost review and the historical earnings screen. Snapshot{' '}
        {snapshot.version}.
      </p>
      <div className="lower">
        <article className="panel">
          <h2>India · Cost analysis</h2>
          <p>
            The 12 selected companies cover ten industries. All grew revenue year over year. Seven lost
            margin under this proxy. The sample is illustrative.
          </p>
          <p className="note">
            Margin = 100 × (operating revenue − total expenses + finance costs) ÷ operating revenue.
          </p>
          <p>
            Depreciation and currency losses in expenses remain. Other income is excluded. Each extra ₹1
            spent per ₹100 of sales reduces margin by one percentage point before other movements.
          </p>
          <p>
            June and prior September figures come from the September 2026 consolidated statements.
            Infosys June uses the half-year less September. Open each company's filing from its header.
            Inventory, mix and volumes can all change a cost line.
          </p>
          <a
            href="https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64077"
            target="_blank"
            rel="noreferrer"
          >
            RBI corporate results · Q2 FY27 ↗
          </a>
        </article>
        <article className="panel">
          <h2>Why no Indian forecasting claim?</h2>
          <p>A separate dataset had limited continuous quarterly histories.</p>
          <table>
            <thead>
              <tr>
                <th>Filter</th>
                <th>Rows</th>
                <th>Names</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries({
                raw: 'Raw sample',
                positive_sales_with_EBITDA: 'Revenue and EBITDA',
                consolidated: 'Consolidated',
                year_comparisons: 'Year-over-year pairs',
              }).map(([k, name]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{fmt(c[k].rows, 0)}</td>
                  <td>{c[k].names}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {c.same_or_earlier_report_date.rows} consolidated observations had dates on or before
            quarter-end. Complete runs of eight quarters under these filters came to {c.continuous_eight}
            .
          </p>
          <a
            href="https://huggingface.co/datasets/HarshitKZ/india-quarterly-results-2019-2026"
            target="_blank"
            rel="noreferrer"
          >
            Fliar Research India sample ↗
          </a>{' '}
          · <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>
        </article>
      </div>
      <section className="panel">
        <h2>US · Evaluating a review budget</h2>
        <p>
          Fit a regularized logistic regression to {fmt(d.training, 0)} observations from 2012–19, then
          tested it on {fmt(d.test, 0)} cases from {fmt(d.experiments[0].firms, 0)} issuers in{' '}
          {d.sectors} two-digit SIC groups during 2022–25. The 12 inputs summarize filed margins,
          seasonality, revenue and changes. A drop means a fall of at least two points in operating
          income as a percentage of revenue versus the same quarter last year. Prevalence was{' '}
          {pct(d.experiments[0].base_pct, 1)}.
        </p>
        <h3>Main test · 20% of each quarter</h3>
        <Comparison rows={d.totals} />
        <p>
          Precision is the share of reviewed alerts that proved right. Recall is the share of declines
          caught. Each quarter's budget rounds up. The simple rule found 32 more declines at 20%.
        </p>
        <h3>Exploratory test · 5% of each quarter</h3>
        <Comparison rows={d.small} />
        <p>
          The model found 19 additional drops and led in six of eight quarters. Eight review budgets were
          tested. Confirm this finding on new data before relying on it.
        </p>
        <h3>Filing dates and selection</h3>
        <p>
          Targets were calendar-aligned US nonfinancial Q2 and Q3 filings. The previous 1st, 4th, 5th,
          8th and 9th quarters had to be filed by the cutoff, with at least $50 million in quarterly
          revenue and margins between −50% and 75%. At a 45-day cutoff the simple rule achieved{' '}
          {pct(d.sensitivity[0].precision_pct, 1)} precision on {fmt(d.sensitivity[0].n, 0)} cases.
        </p>
        <p>
          Building the list from prior filings alone produced {fmt(m.cases, 0)} candidates, including{' '}
          {m.missing} missing outcomes. Of {fmt(m.reviewed, 0)} alerts, {m.unknown} were unknown,
          bounding precision between {pct(m.precision_min, 1)} and {pct(m.precision_max, 1)}. These
          bounds only address missing results in this sample.
        </p>
        <p>
          After disclosure, {fmt(d.cost_pairs, 0)} cases had cost of revenue that reconciled against
          gross profit in both periods. The dataset can contain revisions, mapping changes and tagging
          errors. Results are clustered across companies and eight quarters. They measure historical
          screening performance.
        </p>
        <p>
          Derived from{' '}
          <a href="https://huggingface.co/datasets/ttchopper/openfundex">ttchopper / OpenFundex</a> ·{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> ·{' '}
          <a href="https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets">
            SEC financial statements
          </a>
          .
        </p>
      </section>
    </div>
  )
}
