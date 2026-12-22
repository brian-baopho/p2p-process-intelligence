"""Automatic findings: where a slice of the process is worse than the rest, without being asked.

The dashboard, the AI tools and the tests share this module. ``web/src/core/signals.ts`` is the
same logic for the browser; ``tests/test_web_contract.py`` keeps both in step.

Four detectors, each a plain rule a reader can check by hand (ADR 0009):

- **segment**: a spend area x flow whose issue rate is far above the rate of everything else.
  Checks that fire on the same segment are merged into one finding, so one weak spot gives one
  alert and not four.
- **month**: one settled month far above the segment's own level, on a Laney p'-chart. An
  ordinary p-chart would flag every month here, because with thousands of items per month the
  binomial limits are far narrower than normal month-to-month variation.
- **vendor**: a scored vendor with many more invoices before the order than its size explains.
- **person**: one named user behind a large part of a segregation-of-duties rule.

Significance alone is not enough on 250,000 items (almost every difference is significant), so
every detector also asks for a minimum effect: enough extra cases and a high enough ratio.
"""

from __future__ import annotations

import math

import pandas as pd

import kpi_core as core

CHECKS = ("rework", "invoice_before_po", "sod", "paid_before_gr")
MIN_BASE = 100  # items a segment (or segment-month) needs before it can raise a finding
MIN_EXTRA = 20  # extra cases beyond the overall rate
MIN_RATIO = 1.5  # times the rate of everything else
MIN_Z = 4.0  # about 1 false alarm in 30,000 looks, far more looks than there are segments
MONTH_SIGMA = 3.0  # control limits of the p'-chart
MIN_MONTHS = 6  # settled months needed before a month can be called unusual
PERSON_SHARE = 0.25  # one user holds at least this share of a rule's conflicts


def _z(observed: float, base: float, p: float) -> float:
    """Distance from the expected count in binomial standard errors."""
    if not base or not 0 < p < 1:
        return 0.0
    return (observed - base * p) / math.sqrt(base * p * (1 - p))


def segment_findings(cube: pd.DataFrame) -> list[dict]:
    """Segments (spend area x flow) far above the rest, one finding per segment."""
    found: dict[tuple[str, str], dict] = {}
    for issue in CHECKS:
        g = core.excess_by(cube, issue, ["spend_area", "flow"])
        cases, base = float(g["observed"].sum()), float(g["base"].sum())
        for r in g.itertuples():
            rest_base = base - r.base
            if r.base < MIN_BASE or rest_base < MIN_BASE:
                continue
            rest = (cases - r.observed) / rest_base
            if rest <= 0 or r.excess < MIN_EXTRA or r.rate / rest < MIN_RATIO:
                continue
            if _z(r.observed, r.base, rest) < MIN_Z:
                continue
            f = found.setdefault(
                (r.spend_area, r.flow),
                {
                    "id": f"segment|{r.spend_area}|{r.flow}",
                    "kind": "segment",
                    "spend_area": r.spend_area,
                    "flow": r.flow,
                    "extra": 0.0,
                    "checks": [],
                },
            )
            f["extra"] += float(r.excess)
            f["checks"].append(
                {
                    "issue": issue,
                    "cases": int(r.observed),
                    "base": int(r.base),
                    "rate": float(r.rate),
                    "rest_rate": float(rest),
                    "ratio": float(r.rate / rest),
                    "extra": float(r.excess),
                }
            )
    for f in found.values():
        f["checks"].sort(key=lambda c: (-c["extra"], c["issue"]))
    return list(found.values())


def month_findings(cube: pd.DataFrame) -> list[dict]:
    """Settled months far above the segment's own usual level (Laney p'-chart, upper side)."""
    out = []
    for (area, flow), part in cube.groupby(["spend_area", "flow"]):
        for issue in CHECKS:
            _, num, den = core.ISSUES[issue]
            m = part.groupby("po_month", as_index=False)[[num, den]].sum()
            m = m[m[den] > 0].sort_values("po_month")
            if len(m) < MIN_MONTHS:
                continue
            p = m[num].sum() / m[den].sum()
            if not 0 < p < 1:
                continue
            z = [_z(x, n, p) for x, n in zip(m[num], m[den], strict=True)]
            moving = [abs(b - a) for a, b in zip(z, z[1:], strict=False)]
            sigma = max(1.0, sum(moving) / len(moving) / 1.128)
            for zi, x, n, month in zip(z, m[num], m[den], m["po_month"], strict=True):
                extra = x - n * p
                if n < MIN_BASE or extra < MIN_EXTRA or x / n / p < MIN_RATIO:
                    continue
                if zi <= MONTH_SIGMA * sigma:
                    continue
                label = pd.Timestamp(month).strftime("%Y-%m")
                out.append(
                    {
                        "id": f"month|{area}|{flow}|{issue}|{label}",
                        "kind": "month",
                        "spend_area": area,
                        "flow": flow,
                        "issue": issue,
                        "month": label,
                        "cases": int(x),
                        "base": int(n),
                        "rate": float(x / n),
                        "usual_rate": float(p),
                        "ratio": float(x / n / p),
                        "extra": float(extra),
                    }
                )
    return out


def vendor_findings(risk: pd.DataFrame, metrics: dict) -> list[dict]:
    """Scored vendors with far more invoices before the order than their size explains."""
    o = metrics["overview"]
    p = o["n_invoice_before_po"] / o["n_invoiced_items"] if o["n_invoiced_items"] else 0
    out = []
    for r in risk.itertuples():
        n = r.n_invoiced_items
        cases = round(r.after_the_fact_rate * n)
        extra = cases - n * p
        if extra < MIN_EXTRA or p <= 0 or r.after_the_fact_rate / p < MIN_RATIO:
            continue
        if _z(cases, n, p) < MIN_Z:
            continue
        out.append(
            {
                "id": f"vendor|{r.vendor_id}",
                "kind": "vendor",
                "vendor_id": r.vendor_id,
                "cases": int(cases),
                "base": int(n),
                "rate": float(r.after_the_fact_rate),
                "share": cases / o["n_invoice_before_po"],
                "extra": float(extra),
            }
        )
    return out


def person_findings(metrics: dict) -> list[dict]:
    """Rules where one named user holds a large part of the conflicts."""
    rules = {r["rule_id"]: r for r in metrics["sod_rules"]}
    out = []
    for top in metrics["sod_top_person_by_rule"]:
        rule = rules[top["rule_id"]]
        share = top["n_items"] / rule["n_items"] if rule["n_items"] else 0
        if share >= PERSON_SHARE and top["n_items"] >= MIN_EXTRA:
            out.append(
                {
                    "id": f"person|{top['rule_id']}",
                    "kind": "person",
                    "rule_id": top["rule_id"],
                    "person": top["person"],
                    "cases": int(top["n_items"]),
                    "base": int(rule["n_items"]),
                    "n_people": int(rule["n_people"]),
                    "share": float(share),
                    "extra": float(top["n_items"]),
                }
            )
    return out


def find(cube: pd.DataFrame, risk: pd.DataFrame | None, metrics: dict | None) -> list[dict]:
    """All findings, most extra cases first. Pass a cube that holds settled months only.

    ``risk`` and ``metrics`` describe all items, so leave them out when the cube is filtered.
    """
    out = segment_findings(cube) + month_findings(cube)
    if risk is not None and metrics is not None:
        out += vendor_findings(risk, metrics) + person_findings(metrics)
    return sorted(out, key=lambda f: (-f["extra"], f["id"]))


def settled_cube(cube: pd.DataFrame) -> pd.DataFrame:
    """The cube without order months that were still open when the log ended (ADR 0007)."""
    span = core.settled_range(core.month_maturity(cube))
    return cube if span is None else core.apply(cube, core.Filters(months=span))
