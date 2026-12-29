import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatTime, progression, segmentStats, summarize, toCsv } from "../lib/stats.js";

// 3 segments; attempt 2 resets in segment 2 (index 1), attempt 4 resets in segment 1.
export const sample = {
  game: "Test Game",
  category: "Any%",
  segments: ["Woods", "Castle", "Boss"],
  attempts: [
    { id: 1, started: "2026-12-01T19:00:00Z", finished: true, time: 100, segments: [30, 40, 30] },
    { id: 2, started: "2026-12-02T19:00:00Z", finished: false, time: null, segments: [28] },
    { id: 3, started: "2026-12-03T19:00:00Z", finished: true, time: 95, segments: [31, 36, 28] },
    { id: 4, started: "2026-12-04T19:00:00Z", finished: false, time: null, segments: [] },
    { id: 5, started: "2026-12-05T19:00:00Z", finished: true, time: 97, segments: [29, 38, 30] },
  ],
};

describe("formatTime", () => {
  it("formats minutes, hours and signs", () => {
    expect(formatTime(95.5)).toBe("1:35.50");
    expect(formatTime(5)).toBe("0:05.00");
    expect(formatTime(3725.25)).toBe("1:02:05.25");
    expect(formatTime(-2.5)).toBe("−0:02.50");
    expect(formatTime(2.5, { sign: true })).toBe("+0:02.50");
    expect(formatTime(null)).toBe("—");
    expect(formatTime(180, { decimals: 0 })).toBe("3:00");
    expect(formatTime(185.4, { decimals: 1 })).toBe("3:05.4");
  });
});

describe("summarize", () => {
  const s = summarize(sample);
  it("finds the personal best and completion rate", () => {
    expect(s.pb).toBe(95);
    expect(s.pbAttempt).toBe(3);
    expect(s.attempts).toBe(5);
    expect(s.finished).toBe(3);
    expect(s.completionRate).toBe(0.6);
  });
  it("adds up the best of each segment, from any attempt", () => {
    expect(s.sumOfBest).toBe(28 + 36 + 28); // Woods best comes from a reset run
    expect(s.possibleTimeSave).toBe(3);
  });
  it("gives the median and recent average", () => {
    expect(s.median).toBe(97);
    expect(s.recentAverage).toBeCloseTo(97.333, 2);
  });
  it("handles a category with no finished runs", () => {
    const none = summarize({ ...sample, attempts: [sample.attempts[1]] });
    expect(none.pb).toBeNull();
    expect(none.possibleTimeSave).toBeNull();
    expect(none.sumOfBest).toBeNull();
  });
});

describe("segmentStats", () => {
  const rows = segmentStats(sample);
  it("compares each segment with the PB run", () => {
    expect(rows[1]).toMatchObject({ name: "Castle", best: 36, pbSplit: 36, timeSave: 0, average: 38 });
    expect(rows[0]).toMatchObject({ best: 28, pbSplit: 31, timeSave: 3 });
  });
  it("counts where runs were reset", () => {
    expect(rows.map((r) => [r.reached, r.resets])).toEqual([[5, 1], [4, 1], [3, 0]]);
    expect(rows[0].resetRate).toBe(0.2);
    expect(summarize(sample).mostResets.name).toBe("Woods");
  });
});

describe("progression", () => {
  it("marks each new personal best and tracks the best so far", () => {
    expect(progression(sample).map((p) => [p.id, p.isPb, p.bestSoFar])).toEqual([[1, true, 100], [3, true, 95], [5, false, 95]]);
  });
});

describe("toCsv", () => {
  it("writes one row per attempt with segment columns", () => {
    const lines = toCsv(sample).trim().split("\n");
    expect(lines[0]).toBe("attempt,started,finished,time_seconds,Woods (s),Castle (s),Boss (s)");
    expect(lines[2]).toBe("2,2026-12-02T19:00:00Z,no,,28,,");
    expect(lines).toHaveLength(6);
  });
  it("quotes commas and defuses formulas in names", () => {
    const csv = toCsv({ ...sample, segments: ["=HYPERLINK(1)", "A, B", "C"], attempts: [] });
    expect(csv).toContain("'=HYPERLINK(1) (s)");
    expect(csv).toContain('"A, B (s)"');
  });
});

describe("bundled sample data", () => {
  it("has consistent numbers", () => {
    const data = JSON.parse(readFileSync("../data/runs.json", "utf8"));
    expect(data.length).toBeGreaterThan(0);
    for (const c of data) {
      const s = summarize(c);
      expect(s.sumOfBest).toBeLessThanOrEqual(s.pb);
      for (const a of c.attempts.filter((x) => x.finished)) {
        expect(a.segments.reduce((x, y) => x + y, 0)).toBeCloseTo(a.time, 1);
      }
    }
  });
});

it("carries rounded seconds into minutes", () => {
  expect(formatTime(59.999)).toBe("1:00.00");
  expect(formatTime(3599.999)).toBe("1:00:00.00");
});

it("quotes a segment name with a carriage return", () => {
  const csv = toCsv({ segments: ["a\rb"], attempts: [] });
  expect(csv).toContain('"a\rb (s)"');
});

describe("spread", () => {
  it("is the standard deviation of recent finishes", () => {
    expect(summarize(sample).spread).toBeCloseTo(2.055, 2);
  });
});

describe("skipped splits", () => {
  it("does not count the combined time as the later segment's own", () => {
    const category = {
      game: "G",
      category: "C",
      segments: ["One", "Two"],
      attempts: [
        { id: 1, finished: true, time: 70, segments: [null, 70] },
        { id: 2, finished: true, time: 80, segments: [40, 40] },
      ],
    };
    const two = segmentStats(category)[1];
    expect(two.average).toBe(40);
    expect(two.best).toBe(40);
    expect(two.completed).toBe(1);
    expect(two.pbSplit).toBe(null);
    expect(two.timeSave).toBe(null);
  });
});

describe("best segments saved by LiveSplit", () => {
  const category = {
    game: "G", category: "C", segments: ["A", "B"], golds: [25, null],
    attempts: [{ id: 1, finished: true, time: 70, segments: [30, 40] }],
  };

  it("uses a saved best that is better than anything left in the history", () => {
    expect(segmentStats(category).map((s) => [s.best, s.timeSave])).toEqual([[25, 5], [40, 0]]);
    expect(summarize(category).sumOfBest).toBe(65);
  });
});

it("defuses a name that starts with a tab", () => {
  expect(toCsv({ segments: ["\t=1+1"], attempts: [] })).toContain("'\t=1+1 (s)");
});
