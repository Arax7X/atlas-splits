import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


@unittest.skipIf(os.name == "nt", "Windows reports a closed pipe differently")
class ClosedPipeTests(unittest.TestCase):
    def test_a_reader_that_stops_early_is_not_an_error(self):
        read, write = os.pipe()
        os.close(read)
        try:
            done = subprocess.run([sys.executable, str(ROOT / "collector" / "collect.py"), "export"],
                                  stdout=write, stderr=subprocess.PIPE, timeout=60)
        finally:
            os.close(write)
        self.assertEqual((done.returncode, done.stderr), (141, b""))


if __name__ == "__main__":
    unittest.main()
