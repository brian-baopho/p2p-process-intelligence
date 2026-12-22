# 0008: Read-only KPI tools and an MCP server instead of an in-app chat

**Context.** Process intelligence tools are moving from dashboards towards assistants that answer
questions and take actions, and vendors now expose their process data to AI agents through the
Model Context Protocol (MCP). An assistant that writes its own SQL against an event log is a
risk: it averages rates, counts open months as settled, quotes anonymised values as euros and
can read item-level rows.

**Decision.** Give assistants *governed tools*, not data access.

- `app/kpi_core.py` holds the KPI arithmetic without Streamlit. The dashboard, the tools and the
  tests all call it, so a number cannot mean one thing on screen and another in an answer.
- `app/kpi_tools.py` offers eleven read-only tools (KPIs for a slice, automatic findings, drivers of an issue, month
  trend with open months, vendor watchlist and profile, framework what-if, top paths, SoD rules,
  slowest hand-overs). Every answer is an aggregate, money is a share of value, and caveats
  travel with the numbers. Wrong arguments come back with the list of allowed values.
- `app/mcp_server.py` serves them over MCP (stdio), every tool marked read-only, idempotent and
  closed-world. `make mcp` starts it; any MCP client (Claude Desktop, Claude Code, others) can
  connect.
- `tests/test_kpi_tools.py` checks that tool numbers equal the exported metrics, that no tool
  returns money amounts or item identifiers, and that the server lists the same tools.

**Why no chat inside the dashboard.** (Version 2 has one, see ADR 0009.) A chat in the public dashboard needs an API key, costs
money per question and needs an evaluation set before anyone should trust its answers. The
tools are the part that has to be right first; a chat on top of them is a small step later.

**Not chosen.** Text-to-SQL on the warehouse (no guarantees on grain or definitions), and an
HTTP API (MCP is the interface assistants already speak).
