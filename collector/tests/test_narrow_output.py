import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class NarrowOutputTests(unittest.TestCase):
    def test_import_still_saves_when_the_output_cannot_hold_a_tick(self):
        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder) / "runs.json"
            done = subprocess.run(
                [sys.executable, str(ROOT / "collector" / "collect.py"), "--data", str(data), "import",
                 str(ROOT / "examples" / "lantern-quest-any.lss")],
                env={**os.environ, "PYTHONIOENCODING": "cp1252"}, capture_output=True, timeout=60)
            self.assertEqual(done.returncode, 0, done.stderr)
            self.assertTrue(done.stdout.startswith(b"ok "), done.stdout)
            self.assertTrue(data.exists())


if __name__ == "__main__":
    unittest.main()
