"""sol-btc-bot: a paper-trading-first SMA crossover crypto bot.

Paper trading is the default. Real orders are only ever placed when
``live_mode`` is true in the config AND API keys are supplied through the
environment. Keys are never read from disk or hardcoded.
"""

__version__ = "0.1.0"
