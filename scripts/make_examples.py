#!/usr/bin/env python3
"""Generate the sample .lss files in examples/ for a made-up game.

The runs are random but seeded, so the files are the same every time.
They show a runner improving over a few weeks, with resets along the way.
"""

import random
from datetime import datetime, timedelta, timezone
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parents[1] / "examples"


def lt(seconds: float) -> str:
    h, rem = divmod(seconds, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:010.7f}"


def build(game, category, segments, attempts, seed, start):
    rng = random.Random(seed)
    names = [n for n, _ in segments]
    history = {i: [] for i in range(len(segments))}
    attempt_rows = []
    when = start
    for aid in range(1, attempts + 1):
        when += timedelta(hours=rng.uniform(2, 30))
        skill = 1.18 - 0.16 * (aid / attempts)  # gets faster over time
        total = 0.0
        finished = True
        for i, (_, base) in enumerate(segments):
            if rng.random() < 0.045 + 0.02 * (i == 3):  # resets, more often on a hard segment
                finished = False
                break
            t = base * skill * rng.uniform(0.96, 1.07)
            if rng.random() < 0.06:
                t += rng.uniform(4, 12)  # a mistake
            total += t
            history[i].append((aid, t))
        ended = when + timedelta(seconds=total + 5)
        attrs = f'id="{aid}" started="{when:%m/%d/%Y %H:%M:%S}" isStartedSynced="True" ended="{ended:%m/%d/%Y %H:%M:%S}" isEndedSynced="True"'
        if finished:
            attempt_rows.append(f"    <Attempt {attrs}>\n      <RealTime>{lt(total)}</RealTime>\n    </Attempt>")
        else:
            attempt_rows.append(f"    <Attempt {attrs} />")

    seg_xml = []
    for i, name in enumerate(names):
        times = "\n".join(f'        <Time id="{aid}">\n          <RealTime>{lt(t)}</RealTime>\n        </Time>' for aid, t in history[i])
        seg_xml.append(
            f"    <Segment>\n      <Name>{escape(name)}</Name>\n      <Icon />\n      <SplitTimes>\n        <SplitTime name=\"Personal Best\" />\n      </SplitTimes>\n"
            f"      <BestSegmentTime />\n      <SegmentHistory>\n{times}\n      </SegmentHistory>\n    </Segment>"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n<Run version="1.7.0">\n  <GameIcon />\n'
        f"  <GameName>{escape(game)}</GameName>\n  <CategoryName>{escape(category)}</CategoryName>\n  <Offset>00:00:00</Offset>\n"
        f"  <AttemptCount>{attempts}</AttemptCount>\n  <AttemptHistory>\n" + "\n".join(attempt_rows) + "\n  </AttemptHistory>\n"
        "  <Segments>\n" + "\n".join(seg_xml) + "\n  </Segments>\n  <AutoSplitterSettings />\n</Run>\n"
    )


def main():
    OUT.mkdir(exist_ok=True)
    start = datetime(2026, 10, 24, 18, 0, tzinfo=timezone.utc)
    any_pct = [("Lantern Woods", 24.5), ("River Crossing", 19.0), ("Clocktower", 31.0), ("Glass Caverns", 27.5),
               ("Sky Bridge", 16.0), ("Archive", 22.0), ("Storm Gate", 18.5), ("Final Ascent", 21.0)]
    glitchless = [("Lantern Woods", 31.0), ("River Crossing", 24.0), ("Clocktower", 38.5), ("Glass Caverns", 33.0),
                  ("Sky Bridge", 19.5), ("Archive", 29.0), ("Storm Gate", 23.0), ("Lower Vault", 26.0), ("Final Ascent", 27.5)]
    (OUT / "lantern-quest-any.lss").write_text(build("Lantern Quest (sample)", "Any%", any_pct, 64, 7, start), encoding="utf-8")
    (OUT / "lantern-quest-glitchless.lss").write_text(build("Lantern Quest (sample)", "Glitchless", glitchless, 38, 11, start), encoding="utf-8")
    print("Wrote", ", ".join(p.name for p in sorted(OUT.glob("*.lss"))))


if __name__ == "__main__":
    main()
