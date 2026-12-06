# Dashboard (placeholder)

Reserved for the trading UI. **Styling and layout are intentionally unspecified** —
to be defined separately.

Data the UI can consume today, with no backend changes:

- `../logs/trades.csv` — append-only ledger of every decision and trade
  (columns: ts_utc, event, symbol, signal, action, price, amount, fee, cash,
  position, equity, note).
- `../logs/bot.log` — rotating human-readable event log.
- Equity-curve PNGs written by `backtest` (e.g. `../logs/equity_SOL-USDT.png`).
- `sol_btc_bot.backtest.run_backtest(...)` returns a `BacktestResult` dataclass
  plus a per-bar DataFrame (equity, buy_hold, signals) suitable for charting.

No framework has been chosen. Drop the UI here when the look is specified.
