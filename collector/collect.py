#!/usr/bin/env python3
"""Import LiveSplit .lss files into data/runs.json for the dashboard.

    python3 collector/collect.py import my-splits.lss [more.lss ...]
    python3 collector/collect.py list
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lss import LssError, merge, parse_lss  # noqa: E402

DEFAULT_DATA = Path(__file__).resolve().parents[1] / "data" / "runs.json"


def load(path: Path) -> list[dict]:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, RecursionError) as error:
        raise SystemExit(f"{path} is not valid JSON: {error}") from None
    if not isinstance(data, list):
        raise SystemExit(f"{path} should contain a list of categories.")
    for number, entry in enumerate(data, 1):
        if not is_category(entry):
            raise SystemExit(f"{path}: entry {number} is not a category with a game, category and attempts.")
    return data


def is_category(entry) -> bool:
    return (isinstance(entry, dict)
            and isinstance(entry.get("game"), str)
            and isinstance(entry.get("category"), str)
            and isinstance(entry.get("attempts"), list)
            and all(isinstance(a, dict) and "finished" in a and "time" in a for a in entry["attempts"]))


def save(path: Path, data: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def fmt(seconds: float | None) -> str:
    if seconds is None:
        return "—"
    m, s = divmod(round(seconds, 2), 60)
    h, m = divmod(int(m), 60)
    return f"{h}:{m:02d}:{s:05.2f}" if h else f"{m}:{s:05.2f}"


def mark(symbol: str, plain: str) -> str:
    """The symbol where the output can hold it; redirected output on Windows often cannot."""
    try:
        symbol.encode(sys.stdout.encoding or "ascii")
    except (UnicodeEncodeError, LookupError):
        return plain
    return symbol


def cmd_import(args: argparse.Namespace) -> int:
    data = load(args.data)
    failed = 0
    for file in args.files:
        try:
            category = parse_lss(Path(file), game_time=args.game_time)
        except (OSError, LssError) as error:
            print(f"✗ {file}: {error}", file=sys.stderr)
            failed += 1
            continue
        data = merge(data, category)
        finished = [a for a in category.attempts if a.finished]
        best = min((a.time for a in finished), default=None)
        print(f"{mark('✓', 'ok')} {category.key}: {len(category.attempts)} attempts, {len(finished)} finished, best {fmt(best)}")
    if len(args.files) > failed:
        save(args.data, data)
    return 1 if failed else 0


def cmd_list(args: argparse.Namespace) -> int:
    data = load(args.data)
    if not data:
        print("No categories yet. Import a .lss file first.")
        return 0
    for c in data:
        finished = [a["time"] for a in c["attempts"] if a["finished"]]
        print(f"{c['game']} — {c['category']}: {len(c['attempts'])} attempts, best {fmt(min(finished, default=None))}")
    return 0


def cmd_remove(args: argparse.Namespace) -> int:
    data = load(args.data)
    kept = [c for c in data if (c["game"], c["category"]) != (args.game, args.category)]
    if len(kept) == len(data):
        print(f"No category {args.game} — {args.category}.", file=sys.stderr)
        return 1
    save(args.data, kept)
    print(f"Removed {args.game} — {args.category}")
    return 0


def plain(text: str) -> str:
    """A name from a shared splits file must not run as a formula in a spreadsheet."""
    return "'" + text if text.startswith(("=", "+", "-", "@", "\t", "\r")) else text


def cmd_export(args: argparse.Namespace) -> int:
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["game", "category", "attempt", "finished", "seconds"])
    for c in load(args.data):
        for number, a in enumerate(c["attempts"], 1):
            # LiveSplit's own attempt number, as the dashboard shows it.
            writer.writerow([plain(c["game"]), plain(c["category"]), a.get("id", number), a["finished"], a["time"]])
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import LiveSplit splits for Atlas Splits.")
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA, help="data file (default: data/runs.json)")
    sub = parser.add_subparsers(dest="command", required=True)
    p_import = sub.add_parser("import", help="import one or more .lss files")
    p_import.add_argument("files", nargs="+")
    p_import.add_argument("--game-time", action="store_true",
                          help="use Game Time (loads removed) instead of Real Time")
    p_import.set_defaults(func=cmd_import)
    p_list = sub.add_parser("list", help="show what's in the data file")
    p_list.set_defaults(func=cmd_list)
    p_export = sub.add_parser("export", help="print every attempt as CSV")
    p_export.set_defaults(func=cmd_export)
    p_remove = sub.add_parser("remove", help="delete a category from the data file")
    p_remove.add_argument("game")
    p_remove.add_argument("category")
    p_remove.set_defaults(func=cmd_remove)
    args = parser.parse_args(argv)
    # Game names can hold letters that the output cannot.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="backslashreplace")
    return args.func(args)


def run() -> int:
    """main(), but quiet when the reader of a pipe stops early, as `head` does."""
    try:
        code = main()
        sys.stdout.flush()
        return code
    except BrokenPipeError:
        # Send what is still buffered nowhere, so that exiting stays quiet too.
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        return 141


if __name__ == "__main__":
    raise SystemExit(run())
