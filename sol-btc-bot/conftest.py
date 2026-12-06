"""Ensure the project root is importable so `import sol_btc_bot` works in tests
regardless of how pytest is invoked."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
