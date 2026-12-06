"""Tests for the interactive pair picker."""

import io

from sol_btc_bot.picker import choose_symbol

WATCHLIST = ["SOL/USDT", "BTC/USDT", "ETH/USDT"]


class _TTY(io.StringIO):
    def isatty(self):  # pretend to be an interactive terminal
        return True


def _pick(text, default="SOL/USDT"):
    return choose_symbol(WATCHLIST, default, stdin=_TTY(text), stdout=io.StringIO())


def test_number_selects_option():
    # Menu is default-first then watchlist, deduped: 1=SOL,2=BTC,3=ETH
    assert _pick("2\n") == "BTC/USDT"


def test_blank_uses_default():
    assert _pick("\n") == "SOL/USDT"


def test_custom_pair_is_uppercased():
    assert _pick("ada/usdt\n") == "ADA/USDT"


def test_unknown_falls_back_to_default():
    assert _pick("banana\n") == "SOL/USDT"


def test_out_of_range_falls_back_to_default():
    assert _pick("99\n") == "SOL/USDT"


def test_non_tty_returns_default_without_prompting():
    # Plain StringIO is not a TTY -> no prompt, just the default.
    out = io.StringIO()
    assert choose_symbol(WATCHLIST, "SOL/USDT", stdin=io.StringIO("2\n"), stdout=out) == "SOL/USDT"
    assert out.getvalue() == ""
