"""Just enough DAX to run the measures of the Power BI model without Power BI.

It reads a measure, keeps a filter context the way CALCULATE does, and lets DuckDB do the counting.
It knows only the functions the model uses and stops at anything else, so it cannot pass a measure
it does not understand.
"""

from __future__ import annotations

import re

import duckdb

TOKEN = re.compile(
    r'\s*(?:(?P<text>"(?:[^"]|"")*")|(?P<number>\d+(?:\.\d+)?)|(?P<column>\w+\[[^\]]+\])'
    r"|(?P<measure>\[[^\]]+\])|(?P<name>[A-Z][A-Z.]*|\w+)|(?P<sign><=|>=|<>|&&|\|\||[-+*/&=<>(),]))"
)
LEVELS = [["||"], ["&&"], ["=", "<=", ">=", "<>", "<", ">"], ["&"], ["+", "-"], ["*", "/"]]


def parse(source: str):
    tokens, at = [], 0
    while source[at:].strip():
        m = TOKEN.match(source, at)
        assert m, f"cannot read: {source[at : at + 40]!r}"
        tokens.append((m.lastgroup, m.group(m.lastgroup)))
        at = m.end()
    tokens.append(("end", ""))
    pos = 0

    def take(value=None):
        nonlocal pos
        token = tokens[pos]
        assert value is None or token[1] == value, f"expected {value}, found {token[1]}"
        pos += 1
        return token

    def level(k: int):
        if k == len(LEVELS):
            return single()
        left = level(k + 1)
        while tokens[pos][0] == "sign" and tokens[pos][1] in LEVELS[k]:
            left = ("op", take()[1], left, level(k + 1))
        return left

    def single():
        kind, value = take()
        if value == "(":
            inner = level(0)
            take(")")
            return inner
        if value == "NOT":
            return ("call", "NOT", [single()])
        if kind == "name" and tokens[pos][1] == "(":
            take("(")
            args = []
            while tokens[pos][1] != ")":
                args.append(level(0))
                if tokens[pos][1] == ",":
                    take()
            take(")")
            return ("call", value, args)
        assert kind in ("text", "number", "column", "measure", "name"), value
        return (kind, value)

    tree = level(0)
    assert tokens[pos][0] == "end", tokens[pos]
    return tree


class Model:
    def __init__(self, con: duckdb.DuckDBPyConnection, views: dict[str, str], measures: dict):
        self.con, self.measures = con, {k: parse(v) for k, v in measures.items()}
        self.columns = {}
        for name, sql in views.items():
            con.execute(f"create or replace temp view v_{name} as {sql}")
            self.columns[name] = {c[0] for c in con.sql(f"from v_{name}").description}

    def value(self, measure: str, context: dict | None = None):
        """`context`: a condition in SQL for each filtered column."""
        filters = [(column, f'"{column}" {test}') for column, test in (context or {}).items()]
        return self.run(self.measures[measure], filters)

    def rows(self, table: str, what: str, filters: list):
        # A filter on a table that does not lead here has no effect, as in Power BI.
        tests = [t for column, t in filters if column in self.columns[table]]
        where = " and ".join(["true", *tests])
        return self.con.execute(f"select {what} from v_{table} where {where}").fetchone()[0]

    def condition(self, tree) -> tuple[str, str]:
        """A filter of CALCULATE on one column: the column, and the test in SQL."""
        if tree[0] == "op" and tree[1] == "=" and tree[2][0] == "column":
            value = {"TRUE": "true", "FALSE": "false"}[tree[3][1]]
            return tree[2][1], f'"{tree[2][1]}" = {value}'
        if tree[0] == "call" and tree[1] == "NOT":
            column, test = self.condition(tree[2][0])
            return column, f"not ({test})"
        if tree[0] == "call" and tree[1] == "ISBLANK":
            return tree[2][0][1], f'"{tree[2][0][1]}" is null'
        raise AssertionError(f"unknown filter {tree}")

    def run(self, tree, filters: list):
        kind = tree[0]
        if kind == "text":
            return tree[1][1:-1].replace('""', '"')
        if kind == "number":
            return float(tree[1])
        if kind == "measure":
            return self.run(self.measures[tree[1][1:-1]], filters)
        if kind == "op":
            a, b = self.run(tree[2], filters), self.run(tree[3], filters)
            if tree[1] == "&":
                return f"{a}{b}"
            a, b = a or 0, b or 0  # BLANK counts as nothing in a calculation
            return {
                "+": lambda: a + b,
                "-": lambda: a - b,
                "*": lambda: a * b,
                "<=": lambda: a <= b,
            }[tree[1]]()
        assert kind == "call", tree
        name, args = tree[1], tree[2]
        if name == "CALCULATE":
            inner = list(filters)
            for f in args[1:]:
                if f == ("call", "REMOVEFILTERS", []):
                    inner = []
                elif f == ("call", "ALLSELECTED", []):
                    pass  # nothing is grouped here, so the selection is the context itself
                elif f[:2] == ("call", "KEEPFILTERS"):
                    inner.append(self.condition(f[2][0]))
                else:
                    column, test = self.condition(f)
                    inner = [x for x in inner if x[0] != column] + [(column, test)]
            return self.run(args[0], inner)
        if name == "COUNTROWS":
            return self.rows(args[0][1], "nullif(count(*), 0)", filters)
        column = args[0][1] if args and args[0][0] == "column" else ""
        table = column.split("[")[0]
        if name == "DISTINCTCOUNT":
            return self.rows(table, f'nullif(count(distinct "{column}"), 0)', filters)
        if name in ("SUM", "MEDIAN"):
            return self.rows(table, f'{name.lower()}("{column}")', filters)
        if name == "PERCENTILE.INC":
            return self.rows(table, f'quantile_cont("{column}", {args[1][1]})', filters)
        if name == "SELECTEDVALUE":
            what = f'case when count(distinct "{column}") = 1 then min("{column}") end'
            return self.rows(table, what, filters)
        if name == "DIVIDE":
            a, b = (self.run(x, filters) for x in args)
            return None if a is None or not b else a / b
        if name == "ABS":
            return abs(self.run(args[0], filters))
        if name == "ISBLANK":
            return self.run(args[0], filters) is None
        if name == "IF":
            return self.run(args[1] if self.run(args[0], filters) else args[2], filters)
        if name == "SWITCH":
            asked = self.run(args[0], filters)
            for when, then in zip(args[1::2], args[2::2], strict=True):
                if self.run(when, filters) == asked:
                    return self.run(then, filters)
            return None
        if name == "FORMAT":
            value = self.run(args[0], filters)
            return {"0.0%": f"{value:.1%}", "#,0": f"{value:,.0f}"}[args[1][1][1:-1]]
        raise AssertionError(f"unknown function {name}")
