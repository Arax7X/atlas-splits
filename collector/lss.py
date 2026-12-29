"""Read LiveSplit split files (.lss) into plain run data.

A .lss file stores every attempt at a category: when it started, whether it
finished, the final time, and how long each segment took. Only the standard
library is used.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

_TIME = re.compile(r"^(-)?(?:(\d+)\.)?(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$")


class LssError(ValueError):
    """The file isn't a LiveSplit split file we can read."""


def parse_time(text: str | None) -> float | None:
    """Turn a LiveSplit time such as "00:03:02.4300000" or "1.02:00:00" into seconds."""
    if text is None or not text.strip():
        return None
    match = _TIME.match(text.strip())
    if not match:
        raise LssError(f"Unrecognised time: {text!r}")
    sign, days, hours, minutes, seconds = match.groups()
    total = int(days or 0) * 86400 + int(hours) * 3600 + int(minutes) * 60 + float(seconds)
    return round(-total if sign else total, 3)


def _iso(value: str | None) -> str | None:
    """LiveSplit writes "12/01/2026 19:02:11" (UTC); return ISO 8601."""
    if not value:
        return None
    m = re.match(r"^(\d{2})/(\d{2})/(\d{4}) (\d{2}):(\d{2}):(\d{2})$", value.strip())
    if not m:
        return None
    month, day, year, hh, mm, ss = m.groups()
    return f"{year}-{month}-{day}T{hh}:{mm}:{ss}Z"


def _real_time(node: ET.Element | None) -> float | None:
    if node is None:
        return None
    return parse_time(node.findtext("RealTime"))


@dataclass
class Attempt:
    id: int
    started: str | None
    time: float | None
    segments: list[float | None] = field(default_factory=list)

    @property
    def finished(self) -> bool:
        return self.time is not None

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "started": self.started,
            "finished": self.finished,
            "time": self.time,
            "segments": self.segments,
        }


@dataclass
class Category:
    game: str
    category: str
    segments: list[str]
    attempts: list[Attempt]
    # LiveSplit's own best time for each segment, where the file has one.
    golds: list[float | None] = field(default_factory=list)

    @property
    def key(self) -> str:
        return f"{self.game} — {self.category}"

    def to_dict(self) -> dict:
        data = {
            "game": self.game,
            "category": self.category,
            "segments": self.segments,
            "attempts": [a.to_dict() for a in self.attempts],
        }
        if any(g is not None for g in self.golds):
            data["golds"] = self.golds
        return data


_SUBSPLIT = re.compile(r"^(?:-\s*|\{[^}]*\}\s*)")


def segment_name(text: str, number: int) -> str:
    """Drop LiveSplit's subsplit markers: "-Cave" and "{Forest}Exit" are layout hints."""
    name = text.strip()
    return _SUBSPLIT.sub("", name).strip() or name or f"Segment {number}"


def parse_lss(source: str | bytes | Path) -> Category:
    """Parse the text (or path) of a .lss file."""
    if isinstance(source, Path):
        source = source.read_bytes()
    try:
        root = ET.fromstring(source)
    except (ET.ParseError, LookupError, ValueError) as error:
        raise LssError(f"Not valid XML: {error}") from None
    if root.tag != "Run":
        raise LssError("Not a LiveSplit file: the root element should be <Run>.")

    game = (root.findtext("GameName") or "").strip() or "Unknown game"
    category = (root.findtext("CategoryName") or "").strip() or "Unknown category"
    segment_nodes = root.findall("./Segments/Segment")
    if not segment_nodes:
        raise LssError("The file has no segments.")
    names = [segment_name(s.findtext("Name") or "", i + 1) for i, s in enumerate(segment_nodes)]

    # Segment durations per attempt id, from each segment's history.
    history: list[dict[int, float | None]] = []
    for seg in segment_nodes:
        times: dict[int, float | None] = {}
        for t in seg.findall("./SegmentHistory/Time"):
            try:
                attempt_id = int(t.get("id", ""))
            except ValueError:
                continue
            if attempt_id <= 0:  # LiveSplit uses ids <= 0 for imported or reset history
                continue
            times[attempt_id] = _real_time(t)
        history.append(times)

    attempts = []
    for node in root.findall("./AttemptHistory/Attempt"):
        try:
            attempt_id = int(node.get("id", ""))
        except ValueError:
            continue
        total = _real_time(node)
        segs = [h.get(attempt_id) for h in history]
        # A reset attempt only reached the segments it has times for; trim trailing gaps.
        while segs and segs[-1] is None and total is None:
            segs.pop()
        attempts.append(Attempt(attempt_id, _iso(node.get("started")), total, segs))

    attempts.sort(key=lambda a: a.id)
    # These survive a cleared history, so they can be better than any time left in it.
    golds = [_real_time(s.find("BestSegmentTime")) for s in segment_nodes]
    return Category(game, category, names, attempts, golds)


def merge(existing: list[dict], new: Category) -> list[dict]:
    """Add or replace a category in the stored list, keyed by game and category."""
    data = new.to_dict()
    out = [c for c in existing if not (c.get("game") == new.game and c.get("category") == new.category)]
    out.append(data)
    out.sort(key=lambda c: (c["game"].lower(), c["category"].lower()))
    return out
