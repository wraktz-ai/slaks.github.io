"""Interactive pair picker: a tiny numbered menu for choosing the trading pair.

Used when a command is run without --symbol. Falls back to the default when
input is not interactive (so scripts/CI keep working).
"""

from __future__ import annotations

import sys
from typing import Sequence, TextIO


def choose_symbol(
    watchlist: Sequence[str],
    default: str,
    stdin: TextIO | None = None,
    stdout: TextIO | None = None,
) -> str:
    """Show a numbered menu and return the chosen pair.

    - Empty input -> ``default``.
    - A number -> that watchlist entry.
    - Anything containing ``/`` -> used as a custom pair (e.g. ADA/USDT).
    Non-interactive input (no TTY) returns ``default`` without prompting.
    """
    stdin = stdin or sys.stdin
    stdout = stdout or sys.stdout

    # Build the menu: default first, then the rest of the watchlist (deduped).
    options: list[str] = []
    for sym in [default, *watchlist]:
        if sym and sym not in options:
            options.append(sym)

    if not getattr(stdin, "isatty", lambda: False)():
        return default

    stdout.write("\nPick a pair to trade:\n")
    for i, sym in enumerate(options, 1):
        tag = "  (default)" if sym == default else ""
        stdout.write(f"  {i}. {sym}{tag}\n")
    stdout.write("Enter number, a custom pair like ADA/USDT, or just hit enter: ")
    stdout.flush()

    raw = stdin.readline().strip()
    if not raw:
        return default
    if "/" in raw:
        return raw.upper()
    if raw.isdigit():
        idx = int(raw)
        if 1 <= idx <= len(options):
            return options[idx - 1]
    # Unrecognized input -> safe fallback.
    stdout.write(f"(didn't understand {raw!r}; using {default})\n")
    return default
