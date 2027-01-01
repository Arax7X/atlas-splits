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
    try:
        total = float(int(days or 0) * 86400 + int(hours) * 3600 + int(minutes) * 60) + float(seconds)
    except (ValueError, OverflowError):
        total = float("inf")
    # A number too long to be a time would otherwise crash, or be saved as invalid JSON.
    if total == float("inf"):
        raise LssError(f"Time is too large: {text[:40]!r}")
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


def _time_of(node: ET.Element | None, timing: str) -> float | None:
    if node is None:
        return None
    return parse_time(node.findtext(timing))


def _real_time_only(node: ET.Element) -> bool:
    return bool((node.findtext("RealTime") or "").strip()) and not (node.findtext("GameTime") or "").strip()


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
    game_time: bool = False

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
        if self.game_time:
            data["timing"] = "game"
        return data


_SUBSPLIT = re.compile(r"^(?:-\s*|\{[^}]*\}\s*)")


def segment_name(text: str, number: int) -> str:
    """Drop LiveSplit's subsplit markers: "-Cave" and "{Forest}Exit" are layout hints."""
    name = text.strip()
    return _SUBSPLIT.sub("", name).strip() or name or f"Segment {number}"


def parse_lss(source: str | bytes | Path, game_time: bool = False) -> Category:
    """Parse the text (or path) of a .lss file.

    With game_time, read LiveSplit's Game Time (loads removed) instead of Real Time.
    """
    timing = "GameTime" if game_time else "RealTime"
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
    # Attempts timed without Game Time, say with the load remover off, cannot be compared.
    untimed: set[int] = set()
    for seg in segment_nodes:
        times: dict[int, float | None] = {}
        for t in seg.findall("./SegmentHistory/Time"):
            try:
                attempt_id = int(t.get("id", ""))
            except ValueError:
                continue
            if attempt_id <= 0:  # LiveSplit uses ids <= 0 for imported or reset history
                continue
            times[attempt_id] = _time_of(t, timing)
            if game_time and _real_time_only(t):
                untimed.add(attempt_id)
        history.append(times)

    attempts = []
    for node in root.findall("./AttemptHistory/Attempt"):
        try:
            attempt_id = int(node.get("id", ""))
        except ValueError:
            continue
        total = _time_of(node, timing)
        # A finished run needs its own final time; a reset needs its segment times.
        if game_time and total is None and (_real_time_only(node) or attempt_id in untimed):
            continue
        segs = [h.get(attempt_id) for h in history]
        # A reset attempt only reached the segments it has times for; trim trailing gaps.
        while segs and segs[-1] is None and total is None:
            segs.pop()
        attempts.append(Attempt(attempt_id, _iso(node.get("started")), total, segs))

    attempts.sort(key=lambda a: a.id)
    # These survive a cleared history, so they can be better than any time left in it.
    golds = [_time_of(s.find("BestSegmentTime"), timing) for s in segment_nodes]
    if game_time and all(t is None for t in golds) and all(t is None for h in history for t in h.values()) and all(a.time is None for a in attempts):
        raise LssError("The file has no Game Time. Import it without --game-time.")
    return Category(game, category, names, attempts, golds, game_time)


def merge(existing: list[dict], new: Category) -> list[dict]:
    """Add or replace a category in the stored list, keyed by game and category."""
    data = new.to_dict()
    out = [c for c in existing if not (c.get("game") == new.game and c.get("category") == new.category)]
    out.append(data)
    out.sort(key=lambda c: (c["game"].lower(), c["category"].lower()))
    return out
