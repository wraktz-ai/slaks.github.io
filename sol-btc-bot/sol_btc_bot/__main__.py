"""Command-line entry point.

    python -m sol_btc_bot backtest --symbol SOL/USDT --days 365
    python -m sol_btc_bot paper
    python -m sol_btc_bot live        # refuses unless live_mode AND keys are set
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .config import load_config
from .data import fetch_recent, make_exchange


def _add_common(p: argparse.ArgumentParser) -> None:
    p.add_argument("--config", help="path to config.yaml", default=None)
    p.add_argument("--symbol", help="override trading pair, e.g. BTC/USDT", default=None)
    p.add_argument("--timeframe", help="override candle timeframe, e.g. 1h", default=None)
    p.add_argument("--fast", type=int, help="override fast SMA period", default=None)
    p.add_argument("--slow", type=int, help="override slow SMA period", default=None)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="sol_btc_bot", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    bt = sub.add_parser("backtest", help="run the strategy over historical candles")
    _add_common(bt)
    bt.add_argument("--days", type=float, default=365, help="history window in days")
    bt.add_argument(
        "--out", default=None,
        help="equity-curve PNG path (default: logs/equity_<symbol>.png)",
    )

    paper = sub.add_parser("paper", help="run the live loop in simulated (paper) mode")
    _add_common(paper)
    paper.add_argument("--iterations", type=int, default=None, help="stop after N polls")

    live = sub.add_parser("live", help="run against a real exchange (requires live_mode + keys)")
    _add_common(live)
    live.add_argument("--iterations", type=int, default=None, help="stop after N polls")

    return parser


def _resolve_symbol(args: argparse.Namespace, config) -> None:
    """If no --symbol was given, let the interactive picker choose one."""
    if getattr(args, "symbol", None):
        return
    from .picker import choose_symbol
    chosen = choose_symbol(config.watchlist, config.symbol)
    if chosen != config.symbol:
        config.symbol = chosen
        config.validate()


def _overrides(args: argparse.Namespace) -> dict:
    out: dict = {}
    if getattr(args, "symbol", None):
        out["symbol"] = args.symbol
    if getattr(args, "timeframe", None):
        out["timeframe"] = args.timeframe
    if getattr(args, "fast", None):
        out["fast_period"] = args.fast
    if getattr(args, "slow", None):
        out["slow_period"] = args.slow
    return out


def cmd_backtest(args: argparse.Namespace) -> int:
    from .backtest import format_report, run_backtest

    config = load_config(args.config, overrides=_overrides(args))
    _resolve_symbol(args, config)
    print(f"Fetching ~{args.days:g} days of {config.symbol} {config.timeframe} candles "
          f"from {config.exchange} ...", flush=True)

    exchange = make_exchange(config.exchange)
    df = fetch_recent(exchange, config.symbol, config.timeframe, days=args.days)
    if df.empty:
        print("No candles returned — check symbol/timeframe/exchange.", file=sys.stderr)
        return 2
    print(f"Got {len(df)} candles ({df.index[0]} -> {df.index[-1]}).", flush=True)

    out = args.out
    if out is None:
        safe = config.symbol.replace("/", "-")
        out = str(Path(config.project_root) / "logs" / f"equity_{safe}.png")

    result, _ = run_backtest(df, config, equity_png=out)
    print(format_report(result))
    print("\nReminder: past performance does NOT guarantee future results.")
    return 0


def cmd_paper(args: argparse.Namespace) -> int:
    from .bot import build_paper_bot
    from .live_broker import print_mode_banner

    config = load_config(args.config, overrides=_overrides(args))
    _resolve_symbol(args, config)
    print_mode_banner(live=False)
    bot = build_paper_bot(config)
    bot.run(max_iterations=args.iterations)
    return 0


def cmd_live(args: argparse.Namespace) -> int:
    from .bot import TradingBot
    from .live_broker import LiveBroker

    config = load_config(args.config, overrides=_overrides(args))
    _resolve_symbol(args, config)

    if not config.live_mode:
        print(
            "REFUSING to start live: live_mode is false in config.\n"
            "Set live_mode: true in config.yaml (or LIVE_MODE=true) to enable.",
            file=sys.stderr,
        )
        return 3
    if not config.has_api_keys:
        print(
            "REFUSING to start live: API keys not found in the environment.\n"
            "Export EXCHANGE_API_KEY and EXCHANGE_API_SECRET first.",
            file=sys.stderr,
        )
        return 4

    broker = LiveBroker(config)
    bot = TradingBot(config, broker)
    bot.run(max_iterations=args.iterations)
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    handler = {"backtest": cmd_backtest, "paper": cmd_paper, "live": cmd_live}[args.command]
    try:
        return handler(args)
    except KeyboardInterrupt:
        print("\nInterrupted.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
