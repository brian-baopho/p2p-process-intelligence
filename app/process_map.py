"""Process explorer: Graphviz DOT for the directly-follows graph, at a chosen level of detail.

Two views, as in desktop process mining tools: *frequency* (how many items take a hand-over)
and *waiting time* (median days between the two steps). Nodes are coloured by stage from the
activity catalogue seed, rework steps in rose, so the map and the KPIs share one rulebook.
"""

from __future__ import annotations

from html import escape

import pandas as pd

STAGE_COLORS = {
    "requisition": ("#F1F5F9", "#64748B"),
    "order": ("#EEF2FF", "#4F46E5"),
    "receipt": ("#F0FDFA", "#0D9488"),
    "invoice": ("#FFFBEB", "#D97706"),
    "payment": ("#F5F3FF", "#7C3AED"),
    "rework": ("#FFF1F2", "#E11D48"),
}
WAIT_COLORS = ("#0D9488", "#D97706", "#E11D48")  # quick, middle, slow third


def stage_of(activity: str, catalog: dict[str, dict]) -> str:
    entry = catalog.get(activity)
    if entry is None:
        return "order"
    return "rework" if entry["is_rework"] else entry["stage"]


def top_edges(dfg: pd.DataFrame, n_edges: int) -> pd.DataFrame:
    """The n most frequent hand-overs between two different activities."""
    edges = dfg[dfg["from_activity"] != dfg["to_activity"]]
    return edges.nlargest(n_edges, "n_transitions").reset_index(drop=True)


def bottlenecks(dfg: pd.DataFrame, min_share: float = 0.02, n: int = 3) -> pd.DataFrame:
    """Slowest hand-overs that a meaningful share of items take (median wait, days)."""
    real = dfg[
        (dfg["from_activity"] != dfg["to_activity"])
        & ~dfg["from_activity"].isin(["(start)", "(end)"])
        & ~dfg["to_activity"].isin(["(start)", "(end)"])
        & dfg["median_hours"].notna()
    ]
    n_cases = dfg.loc[dfg["from_activity"] == "(start)", "n_items"].sum() or 1
    frequent = real[real["n_items"] >= min_share * n_cases]
    out = frequent.assign(median_days=frequent["median_hours"] / 24)
    return out.nlargest(n, "median_days").reset_index(drop=True)


def _wait_color(days: float, cut1: float, cut2: float) -> str:
    if days <= cut1:
        return WAIT_COLORS[0]
    return WAIT_COLORS[1] if days <= cut2 else WAIT_COLORS[2]


def to_dot(dfg: pd.DataFrame, catalog: dict[str, dict], n_edges: int = 14, mode: str = "frequency"):
    """DOT text, top to bottom so it stays readable in a page-wide frame."""
    edges = top_edges(dfg, n_edges)
    if edges.empty:
        return 'digraph G { bgcolor="transparent"; "no data"; }'
    peak = edges["n_transitions"].max()
    occurrences = dfg.groupby("to_activity")["n_transitions"].sum()
    loops = dfg[dfg["from_activity"] == dfg["to_activity"]].set_index("from_activity")["n_items"]
    days = (edges["median_hours"] / 24).dropna()
    cut1, cut2 = (days.quantile(1 / 3), days.quantile(2 / 3)) if len(days) else (0, 0)
    lines = [
        "digraph G {",
        'rankdir=TB; bgcolor="transparent"; nodesep=0.45; ranksep=0.42; pad=0.2;',
        'node [shape=box, style="rounded,filled", fontname="Helvetica", fontsize=13, '
        'penwidth=1.4, margin="0.18,0.08"];',
        'edge [fontname="Helvetica", fontsize=11, arrowsize=0.7];',
    ]
    for node in sorted(set(edges["from_activity"]) | set(edges["to_activity"])):
        if node in ("(start)", "(end)"):
            lines.append(
                f'"{node}" [shape=circle, width=0.28, fixedsize=true, label="", '
                'style=filled, fillcolor="#1E1B4B", color="#1E1B4B"];'
            )
            continue
        fill, line = STAGE_COLORS[stage_of(node, catalog)]
        count = f"{int(occurrences.get(node, 0)):,}×"
        if node in loops.index:
            count += f"  ↻ {int(loops[node]):,} items repeat"
        label = f'<<b>{escape(node)}</b><br/><font point-size="10" color="#64748B">{count}</font>>'
        lines.append(f'"{node}" [label={label}, fillcolor="{fill}", color="{line}"];')
    for _, e in edges.iterrows():
        width = 0.8 + 5.2 * e["n_transitions"] / peak
        wait = e["median_hours"] / 24 if pd.notna(e["median_hours"]) else None
        if mode == "waiting" and wait is not None:
            color = _wait_color(wait, cut1, cut2)
            label = f"{wait:.1f} d"
        elif mode == "waiting":
            color, label = "#94A3B8", ""
        else:
            color = "#6366F1"
            label = f"{int(e['n_transitions']):,}"
        lines.append(
            f'"{e["from_activity"]}" -> "{e["to_activity"]}" '
            f'[penwidth={width:.2f}, color="{color}CC", fontcolor="{color}", label=" {label}"];'
        )
    lines.append("}")
    return "\n".join(lines)
