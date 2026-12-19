"""MCP server: lets an AI assistant (Claude Desktop, Claude Code, any MCP client) ask the KPIs.

Run with ``make mcp`` (stdio). The assistant gets the read-only tools in ``kpi_tools.py`` and
nothing else: no SQL, no files, no item-level rows. ADR 0008 explains why tools and not an
in-app chat. Needs the optional extra: ``pip install -e ".[mcp]"``.
"""

from __future__ import annotations

import functools
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations

sys.path.insert(0, str(Path(__file__).resolve().parent))  # kpi_tools sits next to this file

import kpi_tools  # noqa: E402

INSTRUCTIONS = """\
Purchase-to-pay KPIs from the BPI Challenge 2019 event log (one multinational, 2018).
Call list_dimensions first to get valid flows, spend areas and months.
Rules when you answer:
- Quote the numbers the tools return; do not compute new rates by averaging rates.
- Repeat the caveats a tool returns (open months, sample size, what a score means).
- Talk about shares of value, never amounts: values in the log are anonymised.
- A vendor score is a review priority, not evidence of misconduct.
"""


def _explained(fn: Callable[..., Any]) -> Callable[..., Any]:
    """A wrong argument comes back as a readable message (with the allowed values), not a crash,
    so the model can correct itself."""

    @functools.wraps(fn)
    def run(*args: Any, **kwargs: Any) -> Any:
        try:
            return fn(*args, **kwargs)
        except ValueError as exc:
            raise ToolError(str(exc)) from exc

    return run


def build() -> MCPServer:
    """One server with every tool marked read-only, idempotent and closed-world."""
    server = MCPServer(
        name="p2p-process-intelligence",
        title="P2P Process Intelligence KPIs",
        instructions=INSTRUCTIONS,
    )
    safe = ToolAnnotations(readOnlyHint=True, idempotentHint=True, openWorldHint=False)
    for fn in kpi_tools.TOOLS:
        server.add_tool(_explained(fn), name=fn.__name__, annotations=safe)
    return server


if __name__ == "__main__":
    build().run(transport="stdio")
