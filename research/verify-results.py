"""Recalculate the public headline figures from aggregate tables. No private data."""
import csv
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "results" / "india-411"


def read(name):
    with (ROOT / f"{name}.csv").open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def require(condition, label):
    if not condition:
        raise ValueError(label)


def total(rows, key):
    return sum(int(row[key]) for row in rows)


def check():
    old, new = read("ranking"), read("review-budgets")
    keys = {(row["archive"], row["target"], row["budget"]): row for row in old}
    dates = {row["target"] for row in old}
    grid = {(panel, date, cap) for panel in ("42", "43", "45")
            for date in dates for cap in ("20", "30")}
    require(len(old) == len(new) == len(grid) == 66 and set(keys) == grid, "Incomplete ranking grid")
    require({(r["panel"], r["target"], r["budget_pct"]) for r in new} == grid, "Panel mismatch")
    for row in new:
        before = keys[row["panel"], row["target"], row["budget_pct"]]
        k = int(row["slots"])
        require(k == int(before["slots"]) == math.ceil(int(before["n"]) * int(before["budget"]) / 100), "Capacity")
        require(int(before["shared"]) + int(before["unique_each"]) == k, "Overlap")
        for method, column in [("model", "model"), ("baseline", "rule"), ("adaptive", None)]:
            start, hits, pending = (int(row[method + "_" + key]) for key in ("original", "hits", "unknown"))
            require(0 <= start <= hits <= k - pending <= k, "Impossible selection counts")
            if column:
                require(start == int(before["shared_hits"]) + int(before[column + "_unique_hits"]), "Original hits")
    for budget, expected in [("20", (478, 287, 287, 290, 447, 291, 446, 293)),
                             ("30", (714, 402, 402, 406, 671, 406, 671, 403))]:
        group = [r for r in new if r["budget_pct"] == budget]
        slots = total(group, "slots")
        require(total([r for r in old if r["budget"] == budget], "n") == 2334, "Forecast count")
        result = (slots, total(group, "model_original"), total(group, "baseline_original"),
                  total(group, "model_hits"), slots - total(group, "model_unknown"),
                  total(group, "baseline_hits"), slots - total(group, "baseline_unknown"),
                  total(group, "adaptive_hits"))
        require(result == expected, f"Unexpected {budget}% result")
        print(f"{budget}% / {slots} slots / model {result[3]}/{result[4]} / rule {result[5]}/{result[6]} / blend hits {result[7]}")

    probabilities, bands = read("probabilities"), read("calibration")
    def quarterly(method):
        series = [r for r in probabilities if r["method"] == method]
        quarters = {r["target"]: r for r in series if r["target"] != "all"}
        require(set(quarters) == dates and len(series) == 12, "Quarterly probability grid")
        counts = tuple(total(quarters.values(), key) for key in ("known", "events", "unknown"))
        require(counts == (2178, 692, 156), "Original outcomes")
        brier = sum(float(r["brier"]) * int(r["known"]) for r in quarters.values()) / counts[0]
        pooled = next(r for r in series if r["target"] == "all")
        require(abs(brier - float(pooled["brier"])) < 1.1e-7, "Weighted Brier loss")
        return brier, {q: float(r["brier"]) for q, r in quarters.items()}

    loss, a = quarterly("ensemble24")
    reference, b = quarterly("frequency")
    adjusted, _ = quarterly("recalibrated")
    wins = sum(a[q] < b[q] for q in dates)
    require(wins == 10 and loss < adjusted and round(100 * (1 - loss / reference), 1) == 5.8, "Brier comparison")
    high = next(r for r in bands if r["method"] == "ensemble24" and float(r["low_inclusive"]) == 0.8)
    require((int(high["events"]), int(high["known"])) == (86, 110), "Upper band")
    print(f"Original Brier loss {loss:.6f} vs {reference:.6f} / relative reduction {1 - loss/reference:.1%} / {wins}/11 quarters")
    print("Aggregate arithmetic verified. Source filings, labels and ranks require a separate audit.")


if __name__ == "__main__":
    check()
