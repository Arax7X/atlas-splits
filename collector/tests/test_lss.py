import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lss import LssError, merge, parse_lss, parse_time  # noqa: E402
import collect  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]

SMALL = """<?xml version="1.0" encoding="UTF-8"?>
<Run version="1.7.0">
  <GameName>Test Game</GameName>
  <CategoryName>Any%</CategoryName>
  <AttemptHistory>
    <Attempt id="1" started="12/01/2026 19:02:11" ended="12/01/2026 19:05:20"><RealTime>00:03:05.5000000</RealTime></Attempt>
    <Attempt id="2" started="12/02/2026 20:00:00" ended="12/02/2026 20:01:00" />
    <Attempt id="3" started="12/03/2026 21:00:00" ended="12/03/2026 21:03:00"><RealTime>00:03:00.2500000</RealTime></Attempt>
  </AttemptHistory>
  <Segments>
    <Segment>
      <Name>Start &amp; Woods</Name>
      <SegmentHistory>
        <Time id="-4"><RealTime>00:00:59.0000000</RealTime></Time>
        <Time id="1"><RealTime>00:01:00.5000000</RealTime></Time>
        <Time id="2"><RealTime>00:01:02.0000000</RealTime></Time>
        <Time id="3"><RealTime>00:00:58.2500000</RealTime></Time>
      </SegmentHistory>
    </Segment>
    <Segment>
      <Name>Castle</Name>
      <SegmentHistory>
        <Time id="1"><RealTime>00:02:05.0000000</RealTime></Time>
        <Time id="2" />
        <Time id="3"><RealTime>00:02:02.0000000</RealTime></Time>
      </SegmentHistory>
    </Segment>
  </Segments>
</Run>
"""


class GameTime(unittest.TestCase):
    LOADS = """<Run><GameName>G</GameName><CategoryName>C</CategoryName>
  <AttemptHistory>
    <Attempt id="1"><RealTime>00:02:00</RealTime><GameTime>00:01:40</GameTime></Attempt>
    <Attempt id="2"><RealTime>00:01:30</RealTime></Attempt>
    <Attempt id="3" />
  </AttemptHistory>
  <Segments><Segment><Name>A</Name>
    <BestSegmentTime><RealTime>00:01:30</RealTime><GameTime>00:01:35</GameTime></BestSegmentTime>
    <SegmentHistory>
      <Time id="1"><RealTime>00:02:00</RealTime><GameTime>00:01:40</GameTime></Time>
      <Time id="2"><RealTime>00:01:30</RealTime></Time>
    </SegmentHistory>
  </Segment></Segments>
</Run>"""

    def test_reads_game_time_and_leaves_out_runs_without_it(self):
        cat = parse_lss(self.LOADS, game_time=True)
        self.assertEqual([(a.id, a.time, a.segments) for a in cat.attempts], [(1, 100, [100]), (3, None, [])])
        self.assertEqual(cat.golds, [95])
        self.assertEqual(cat.to_dict()["timing"], "game")

    def test_real_time_stays_the_default(self):
        cat = parse_lss(self.LOADS)
        self.assertEqual([a.time for a in cat.attempts], [120, 90, None])
        self.assertNotIn("timing", cat.to_dict())

    def test_a_file_without_game_time_says_so(self):
        with self.assertRaisesRegex(LssError, "no Game Time"):
            parse_lss(SMALL, game_time=True)

    def test_command_line_option(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, data = Path(tmp) / "g.lss", Path(tmp) / "runs.json"
            source.write_text(self.LOADS, encoding="utf-8")
            self.assertEqual(collect.main(["--data", str(data), "import", "--game-time", str(source)]), 0)
            self.assertEqual(json.loads(data.read_text(encoding="utf-8"))[0]["attempts"][0]["time"], 100)


class SubsplitNames(unittest.TestCase):
    def test_markers_are_not_part_of_the_name(self):
        text = SMALL.replace("<Name>Start &amp; Woods</Name>", "<Name>-Woods</Name>").replace(
            "<Name>Castle</Name>", "<Name>{World 1}Castle</Name>")
        self.assertEqual(parse_lss(text).segments, ["Woods", "Castle"])


class ParseTime(unittest.TestCase):
    def test_formats(self):
        self.assertEqual(parse_time("00:03:02.4300000"), 182.43)
        self.assertEqual(parse_time("1:02:03"), 3723)
        self.assertEqual(parse_time("1.02:00:00"), 93600)
        self.assertEqual(parse_time("-00:00:01.5"), -1.5)
        self.assertIsNone(parse_time(""))
        self.assertIsNone(parse_time(None))

    def test_rejects_garbage(self):
        with self.assertRaises(LssError):
            parse_time("three minutes")


class ParseLss(unittest.TestCase):
    def setUp(self):
        self.cat = parse_lss(SMALL)

    def test_names(self):
        self.assertEqual(self.cat.game, "Test Game")
        self.assertEqual(self.cat.category, "Any%")
        self.assertEqual(self.cat.segments, ["Start & Woods", "Castle"])
        self.assertEqual(self.cat.key, "Test Game — Any%")

    def test_attempts(self):
        a1, a2, a3 = self.cat.attempts
        self.assertEqual((a1.id, a1.started, a1.time, a1.finished), (1, "2026-12-01T19:02:11Z", 185.5, True))
        self.assertEqual(a1.segments, [60.5, 125.0])
        self.assertFalse(a2.finished)
        self.assertEqual(a2.segments, [62.0], "a reset keeps only the segments it reached")
        self.assertEqual(a3.segments, [58.25, 122.0])

    def test_ignores_imported_history(self):
        # id -4 belongs to no attempt and must not show up anywhere
        self.assertNotIn(59.0, [t for a in self.cat.attempts for t in a.segments])

    def test_to_dict_is_json(self):
        data = json.loads(json.dumps(self.cat.to_dict()))
        self.assertEqual(data["attempts"][1], {"id": 2, "started": "2026-12-02T20:00:00Z", "finished": False, "time": None, "segments": [62.0]})

    def test_bad_files(self):
        for text, message in [
            ("not xml", "Not valid XML"),
            ("<Splits/>", "root element"),
            ("<Run><GameName>x</GameName></Run>", "no segments"),
        ]:
            with self.subTest(text=text), self.assertRaisesRegex(LssError, message):
                parse_lss(text)

    def test_examples_parse(self):
        for path in sorted((ROOT / "examples").glob("*.lss")):
            with self.subTest(path=path.name):
                cat = parse_lss(path)
                self.assertGreater(len(cat.attempts), 10)
                for a in cat.attempts:
                    if a.finished:
                        self.assertEqual(len(a.segments), len(cat.segments))
                        self.assertAlmostEqual(sum(a.segments), a.time, delta=0.05)


class Merge(unittest.TestCase):
    def test_replaces_same_category_and_sorts(self):
        cat = parse_lss(SMALL)
        existing = [{"game": "Zeta", "category": "100%", "segments": [], "attempts": []},
                    {"game": "Test Game", "category": "Any%", "segments": ["old"], "attempts": []}]
        out = merge(existing, cat)
        self.assertEqual([c["game"] for c in out], ["Test Game", "Zeta"])
        self.assertEqual(out[0]["segments"], ["Start & Woods", "Castle"])


class Cli(unittest.TestCase):
    def test_import_and_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            lss = Path(tmp, "run.lss")
            lss.write_text(SMALL, encoding="utf-8")
            data = Path(tmp, "runs.json")
            self.assertEqual(collect.main(["--data", str(data), "import", str(lss)]), 0)
            stored = json.loads(data.read_text())
            self.assertEqual(len(stored), 1)
            self.assertEqual(len(stored[0]["attempts"]), 3)
            # importing again replaces instead of duplicating
            collect.main(["--data", str(data), "import", str(lss)])
            self.assertEqual(len(json.loads(data.read_text())), 1)
            self.assertEqual(collect.main(["--data", str(data), "list"]), 0)

    def test_bad_file_fails_without_touching_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            bad = Path(tmp, "bad.lss")
            bad.write_text("nope", encoding="utf-8")
            data = Path(tmp, "runs.json")
            self.assertEqual(collect.main(["--data", str(data), "import", str(bad)]), 1)
            self.assertFalse(data.exists())

    def test_format(self):
        self.assertEqual(collect.fmt(185.5), "3:05.50")
        self.assertEqual(collect.fmt(3725.25), "1:02:05.25")
        self.assertEqual(collect.fmt(None), "—")


class BadEncoding(unittest.TestCase):
    def test_unknown_encoding_is_a_readable_error(self):
        with self.assertRaises(LssError):
            parse_lss(b'<?xml version="1.0" encoding="x-bad"?><Run/>')

class Format(unittest.TestCase):
    def test_rounding_carries(self):
        self.assertEqual(collect.fmt(59.999), "1:00.00")

class DamagedData(unittest.TestCase):
    def test_message_instead_of_traceback(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "runs.json"
            path.write_text("[{", encoding="utf-8")
            with self.assertRaisesRegex(SystemExit, "not valid JSON"):
                collect.load(path)

class Remove(unittest.TestCase):
    def test_remove_one_category(self):
        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder) / "runs.json"
            data.write_text(json.dumps([{"game": "G", "category": "Any%", "attempts": []}]))
            self.assertEqual(collect.main(["--data", str(data), "remove", "G", "100%"]), 1)
            self.assertEqual(collect.main(["--data", str(data), "remove", "G", "Any%"]), 0)
            self.assertEqual(json.loads(data.read_text()), [])

class Export(unittest.TestCase):
    def test_attempts_become_rows(self):
        import contextlib, io
        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder) / "runs.json"
            data.write_text(json.dumps([{"game": "G, the", "category": "Any%",
                                         "attempts": [{"finished": True, "time": 61.5}]}]))
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(collect.main(["--data", str(data), "export"]), 0)
        self.assertEqual(out.getvalue().splitlines()[1], '"G, the",Any%,1,True,61.5')

class WrongShape(unittest.TestCase):
    def test_bad_entries_give_a_message(self):
        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder) / "runs.json"
            for text in ("[1]", "[{}]", '[{"game":"g","category":"c","attempts":[{}]}]', "[" * 100000):
                data.write_text(text)
                with self.assertRaises(SystemExit) as raised:
                    collect.main(["--data", str(data), "list"])
                self.assertIn("runs.json", str(raised.exception))

class ExportNumbers(unittest.TestCase):
    def test_keeps_the_attempt_numbers_the_dashboard_shows(self):
        import contextlib
        import io

        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder) / "runs.json"
            data.write_text('[{"game":"g","category":"c","attempts":[{"id":57,"finished":false,"time":null}]}]')
            with contextlib.redirect_stdout(io.StringIO()) as out:
                collect.main(["--data", str(data), "export"])
        self.assertEqual(out.getvalue().splitlines()[1], "g,c,57,False,")


class Formulas(unittest.TestCase):
    def test_names_are_defused(self):
        self.assertEqual(collect.plain('=HYPERLINK("x")'), '\'=HYPERLINK("x")')
        self.assertEqual(collect.plain("Any%"), "Any%")


class GoldTests(unittest.TestCase):
    def test_keeps_the_best_segment_times_livesplit_saved(self):
        text = SMALL.replace("<Name>Castle</Name>",
                             "<Name>Castle</Name><BestSegmentTime><RealTime>00:01:59</RealTime></BestSegmentTime>")
        self.assertEqual(parse_lss(text).to_dict()["golds"], [None, 119.0])
        self.assertNotIn("golds", parse_lss(SMALL).to_dict())


if __name__ == "__main__":
    unittest.main()
