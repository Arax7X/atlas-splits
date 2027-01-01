import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "collector"))

from lss import LssError, parse_time  # noqa: E402


class HugeTimeTests(unittest.TestCase):
    def test_a_time_too_large_to_hold_is_an_error(self):
        for text in ("9" * 400 + ".00:00:00", "9" * 5000 + ":00:00"):
            with self.assertRaises(LssError):
                parse_time(text)


if __name__ == "__main__":
    unittest.main()
