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
OKX_CANDLES = "https://www.okx.com/api/v5/market/candles"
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


def fetch_recent_closes(symbol: str, bars: int = 300) -> list[float]:
    """Return the most recent `bars` closes (ascending) in one request."""
    inst = symbol.replace("/", "-")
    bars = min(bars, 300)  # OKX candles endpoint caps at 300
    url = f"{OKX_CANDLES}?instId={inst}&bar={TIMEFRAME}&limit={bars}"
    rows = _get_json(url).get("data", [])
    # Newest first -> reverse to ascending.
    rows = sorted(rows, key=lambda r: int(r[0]))
    return [float(r[4]) for r in rows]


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


def signal_now(symbol: str) -> int:
    """Read-only: current SMA regime and what the strategy would do now."""
    print(f"\nChecking {symbol} {TIMEFRAME}...")
    closes = fetch_recent_closes(symbol, bars=300)
    if len(closes) < SLOW + 2:
        print("Not enough data. Try another coin.")
        return 1

    fast = sma(closes, FAST)
    slow = sma(closes, SLOW)

    def is_long(i: int) -> int:
        return 1 if (fast[i] is not None and slow[i] is not None and fast[i] > slow[i]) else 0

    price = closes[-1]
    f, s = fast[-1], slow[-1]
    long_now = is_long(len(closes) - 1)

    # Find the most recent crossover (change in regime) and how long ago.
    last_cross = None
    bars_ago = None
    for i in range(len(closes) - 1, 0, -1):
        if is_long(i) != is_long(i - 1):
            last_cross = "BUY (fast crossed up)" if is_long(i) else "SELL (fast crossed down)"
            bars_ago = (len(closes) - 1) - i
            break

    # What the strategy would do on THIS bar.
    just_crossed = bars_ago == 0
    if just_crossed and long_now:
        action = ">> BUY now (fresh cross up)"
    elif just_crossed and not long_now:
        action = ">> SELL / go flat now (fresh cross down)"
    elif long_now:
        action = "HOLD — stay long (already in)"
    else:
        action = "WAIT — stay flat (no long signal)"

    gap = (f - s) / s * 100 if (f and s) else 0.0
    print("\n" + "-" * 40)
    print(f" {symbol}  {TIMEFRAME}  SMA {FAST}/{SLOW}")
    print("-" * 40)
    print(f" price now     : {price:,.4f}")
    print(f" fast SMA({FAST}) : {f:,.4f}")
    print(f" slow SMA({SLOW}) : {s:,.4f}")
    print(f" fast vs slow  : {gap:+.2f}%  ({'above' if gap>0 else 'below'})")
    print(f" regime        : {'LONG' if long_now else 'FLAT'}")
    if last_cross:
        when = "this bar" if bars_ago == 0 else f"{bars_ago} bar(s) ago"
        print(f" last signal   : {last_cross}, {when}")
    print("-" * 40)
    print(f" {action}")
    print("-" * 40)
    print(" Read-only. No orders. Not financial advice.")
    return 0


def run_backtest_flow(symbol: str) -> int:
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


def main() -> int:
    print("=" * 40)
    print(" solbot — phone (simulation, no keys)")
    print("=" * 40)
    print("What do you want?")
    print("  1. Signal now  (what would it do right now)")
    print("  2. Backtest    (how it did over history)")
    choice = ask("Choose", "1")

    symbol = pick_symbol()
    if choice.strip() == "2":
        return run_backtest_flow(symbol)
    return signal_now(symbol)


if __name__ == "__main__":
    raise SystemExit(main())
