// An original URL that returned 404 twice remains in the manifest. Route it
// to manual review, leave all result fields null, and never replace the firm.
import { DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync('var/study45/holdout.sqlite', { timeout: 10000 })
const result = db
  .prepare(
    "UPDATE filings SET status='review' WHERE status='queued' AND error='NSE HTTP 404' AND attempts>=2 AND report IS NULL AND hash IS NULL",
  )
  .run()
console.log('Original URLs still missing after retry', result.changes)
db.close()
