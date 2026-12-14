#!/usr/bin/env python3
import json
from datetime import date
from pathlib import Path


def collect(output: Path) -> int:
    data = {
        "id": str(int(date.today().strftime("%Y%m%d"))),
        "date": date.today().isoformat(),
        "category": "Any%",
        "segments": 8,
        "timeSeconds": 180.0,
        "result": "Clean",
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    matches = []
    if output.exists():
        matches = json.loads(output.read_text(encoding="utf-8"))
    matches.insert(0, data)
    output.write_text(json.dumps(matches, indent=2) + "\n", encoding="utf-8")
    return len(matches)


if __name__ == "__main__":
    print(f"Collected {collect(Path(__file__).parents[1] / 'data' / 'matches.json')} match(es)")
