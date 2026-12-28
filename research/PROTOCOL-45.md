# Expense and disclosure test

Fixed before analysing the new historical labels. The local selection manifest hash is 5791ae93d1fe5a2fb6db08d07dde689cef74450b17e7c10b8e917f48871ab8a5. This is a local record, without third-party registration.

## Population

From the 4.3 listings index take the first 90 SHA-256 sorted symbols with five original filings in the initial five quarters beginning December 2022, after removing old selection manifests and development, 4.2 and 4.3 issuer matches. The sort key is MW-cost45| followed by symbol. After collection, exclude any remaining issuer overlap by BSE code, symbol, ISIN and normalized issuer name. Allow missing reports. Never score December 2026 outcomes. The 90 firms are unfamiliar to the fitted models. Some may already have appeared in the live operational database. The test overlaps earlier calendar periods. Real forward results require waiting for filings.

## Candidate

Train expanding windows using the original 4.3 development archive and sealed factor database. Refit the 4.3 residual with prior public labels only. Add reported changes in staff, materials, purchases, depreciation and other expense shares and an input inventory adjustment. Include robust contemporaneous peer differences based on a similar prior cost mix, using development companies only. Differences use the same available expense lines in each period. Reported-company features do not depend on finding a transcript.

Test whether dated text can add information. Compare each available original outlook candidate to cost pressure and relief examples using the bundled MiniLM model. Allow a direct raw input price feature only where a unique, unhedged reference candidate matches an available commodity release. No model inference about a company's actual hedge ratio. Activate each text feature only after at least 40 eligible training rows across at least 12 firms. Report the availability of these fields and compare against the same candidate without text. Do not substitute recent reports for older ones. Freeze the evidence snapshot used in this experiment before scoring. No tuning after the new evaluation.

## Evaluation

Predict a decline of at least two margin percentage points against the same quarter last year. Use the existing day 70 IST cutoff, same 4.2 anchor, half-strength ridge adjustment, ceiling review budgets, BSE tie breaks and 1,200 paired quarter bootstrap. Rank the entire eligible group before looking up outcomes. Exclude unavailable outcomes from precision and show counts. Report 20% and 30% against last margin and 4.3 on the same companies. A pass requires more hits and better precision, more quarter wins than losses and a strictly positive lower interval endpoint for both budgets against both references. If unsuccessful leave deployed scores unchanged. The AI extraction itself needs separate human validation of purchase direction, reporting scope and mapped prices.
