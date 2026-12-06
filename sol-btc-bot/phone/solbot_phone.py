#!/usr/bin/env python3
"""solbot_phone — a-Shell / a-Shell mini friendly backtest (stdlib only).

Runs the same 20/50 SMA crossover backtest as sol-btc-bot, but with NO third-
party packages: no ccxt, no pandas, no matplotlib. It uses only Python's
standard library, so it runs in a-Shell mini on iPhone with zero `pip install`.

Usage (in a-Shell):
    python solbot_phone.py

It will ask which coin and how many days, fetch public OKX candles, and print
the results with a text equity chart. SIMULATION ONLY — no keys, no orders.
"""

from __future__ import annotations

import json
import sys
import urllib.request

# ---- Settings (edit these if you like) -----------------------------------
DEFAULT_SYMBOL = "SOL/USDT"
WATCHLIST = ["SOL/USDT", "BTC/USDT", "ETH/USDT", "XRP/USDT", "DOGE/USDT"]
DEFAULT_DAYS = 180
TIMEFRAME = "1H"          # OKX bar size: 1m,5m,15m,1H,4H,1D
FAST, SLOW = 20, 50       # SMA periods
FEES = 0.001              # 0.10% per trade
SLIPPAGE = 0.0005         # 0.05% per fill
POSITION_FRACTION = 0.25  # 25% of equity per entry
STARTING_CASH = 10_000.0

OKX_HISTORY = "https://www.okx.com/api/v5/market/history-candles"
MS_PER_DAY = 86_400_000
_BAR_MS = {"1m": 60_000, "5m": 300_000, "15m": 900_000,
           "1H": 3_600_000, "4H": 14_400_000, "1D": 86_400_000}


# ---- Tiny input helpers --------------------------------------------------
def ask(prompt: str, default: str) -> str:
    try:
        raw = input(f"{prompt} [{default}]: ").strip()
    except EOFError:
        return default
    return raw or default


def pick_symbol() -> str:
    print("\nPick a coin:")
    for i, s in enumerate(WATCHLIST, 1):
        print(f"  {i}. {s}")
    raw = ask("Number, custom pair (e.g. ADA/USDT), or enter", "1")
    if "/" in raw:
        return raw.upper()
    if raw.isdigit() and 1 <= int(raw) <= len(WATCHLIST):
        return WATCHLIST[int(raw) - 1]
    return DEFAULT_SYMBOL


# ---- Data fetch (OKX public REST, stdlib urllib) -------------------------
def fetch_candles(symbol: str, days: int) -> list[tuple[int, float]]:
    """Return [(timestamp_ms, close), ...] ascending for the last `days`."""
    inst = symbol.replace("/", "-")
    bar_ms = _BAR_MS[TIMEFRAME]
    now_ms = _server_now_ms()
    since = now_ms - days * MS_PER_DAY

    out: dict[int, float] = {}
    after = now_ms
    pages = 0
    max_pages = (days * MS_PER_DAY) // (bar_ms * 100) + 5
    while pages < max_pages:
        url = f"{OKX_HISTORY}?instId={inst}&bar={TIMEFRAME}&after={after}&limit=100"
        rows = _get_json(url).get("data", [])
        if not rows:
            break
        for r in rows:
            ts = int(r[0])
            out[ts] = float(r[4])
        oldest = min(int(r[0]) for r in rows)
        if oldest <= since:
            break
        after = oldest
        pages += 1
        sys.stdout.write(f"\r  fetching... {len(out)} candles")
        sys.stdout.flush()
    print()
    series = sorted((ts, c) for ts, c in out.items() if ts >= since)
    return series


def _get_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "solbot-phone/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _server_now_ms() -> int:
    try:
        data = _get_json("https://www.okx.com/api/v5/public/time")
        return int(data["data"][0]["ts"])
    except Exception:
        import time
        return int(time.time() * 1000)


# ---- Strategy + paper simulation (pure Python) ---------------------------
def sma(values: list[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    run = 0.0
    for i, v in enumerate(values):
        run += v
        if i >= period:
            run -= values[i - period]
        if i >= period - 1:
            out[i] = run / period
    return out


def backtest(closes: list[float]) -> dict:
    fast = sma(closes, FAST)
    slow = sma(closes, SLOW)

    cash = STARTING_CASH
    position = 0.0
    avg_entry = 0.0
    realized = []
    fees_paid = 0.0
    equity_curve = []
    prev_long = 0

    for i, price in enumerate(closes):
        long_now = 1 if (fast[i] is not None and slow[i] is not None and fast[i] > slow[i]) else 0
        signal = long_now - prev_long  # +1 buy, -1 sell
        prev_long = long_now

        if signal == 1 and position == 0.0:
            equity = cash + position * price
            amt = (equity * POSITION_FRACTION) / price
            fill = price * (1 + SLIPPAGE)
            cost = fill * amt
            fee = cost * FEES
            if cost + fee <= cash:
                cash -= cost + fee
                position = amt
                avg_entry = (cost + fee) / amt
                fees_paid += fee
        elif signal == -1 and position > 0.0:
            fill = price * (1 - SLIPPAGE)
            proceeds = fill * position
            fee = proceeds * FEES
            proceeds -= fee
            realized.append(proceeds - avg_entry * position)
            cash += proceeds
            fees_paid += fee
            position = 0.0
            avg_entry = 0.0

        equity_curve.append(cash + position * price)

    final = equity_curve[-1]
    wins = sum(1 for r in realized if r > 0)
    peak = equity_curve[0]
    max_dd = 0.0
    for e in equity_curve:
        peak = max(peak, e)
        max_dd = min(max_dd, e / peak - 1)

    return {
        "final": final,
        "total_return": final / STARTING_CASH - 1,
        "buy_hold": closes[-1] / closes[0] - 1,
        "trades": len(realized),
        "wins": wins,
        "win_rate": (wins / len(realized)) if realized else 0.0,
        "max_dd": max_dd,
        "fees": fees_paid,
        "equity": equity_curve,
        "buy_hold_curve": [STARTING_CASH * (c / closes[0]) for c in closes],
    }


# ---- Text chart ----------------------------------------------------------
def sparkline(series: list[float], width: int = 36) -> str:
    blocks = "▁▂▃▄▅▆▇█"
    step = max(1, len(series) // width)
    pts = series[::step][:width]
    lo, hi = min(pts), max(pts)
    if hi == lo:
        return blocks[0] * len(pts)
    return "".join(blocks[int((v - lo) / (hi - lo) * (len(blocks) - 1))] for v in pts)


def main() -> int:
    print("=" * 40)
    print(" solbot — phone backtest (simulation)")
    print("=" * 40)
    symbol = pick_symbol()
    days = int(ask("How many days", str(DEFAULT_DAYS)) or DEFAULT_DAYS)

    print(f"\nFetching {symbol} {TIMEFRAME} for ~{days}d from OKX...")
    series = fetch_candles(symbol, days)
    if len(series) < SLOW + 2:
        print("Not enough data returned. Try a different coin or fewer days.")
        return 1
    closes = [c for _, c in series]

    r = backtest(closes)
    pct = lambda x: f"{x*100:+.1f}%"
    print("\n" + "-" * 40)
    print(f" {symbol}  {TIMEFRAME}  SMA {FAST}/{SLOW}")
    print("-" * 40)
    print(f" candles       : {len(closes)}")
    print(f" start equity  : {STARTING_CASH:,.0f}")
    print(f" final equity  : {r['final']:,.0f}")
    print(f" strategy ret  : {pct(r['total_return'])}")
    print(f" buy & hold    : {pct(r['buy_hold'])}")
    print(f" edge vs B&H   : {pct(r['total_return'] - r['buy_hold'])}")
    print(f" trades        : {r['trades']}")
    print(f" win rate      : {r['win_rate']*100:.0f}%  ({r['wins']}/{r['trades']})")
    print(f" max drawdown  : {pct(r['max_dd'])}")
    print(f" fees paid     : {r['fees']:,.0f}")
    print("-" * 40)
    print(" strategy : " + sparkline(r["equity"]))
    print(" buy&hold : " + sparkline(r["buy_hold_curve"]))
    print("-" * 40)
    print(" Simulation only. Past != future.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
