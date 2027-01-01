import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseLss, parseTime } from "../lib/lss.js";

const read = (path) => readFileSync(`../${path}`, "utf8");
const run = (body) => `<Run><GameName>G</GameName><CategoryName>Any%</CategoryName>${body}</Run>`;

describe("reading .lss files in the browser", () => {
  it("gives the same data as the Python importer for the example files", () => {
    const imported = JSON.parse(read("data/runs.json"));
    for (const name of ["lantern-quest-any", "lantern-quest-glitchless"]) {
      const parsed = parseLss(read(`examples/${name}.lss`));
      expect(parsed).toEqual(imported.find((c) => c.category === parsed.category));
    }
  });

  it("handles resets, subsplit names and Game Time", () => {
    const xml = run(`
      <AttemptHistory>
        <Attempt id="1" started="12/01/2026 19:02:11"><RealTime>00:01:40.5000000</RealTime><GameTime>00:01:30</GameTime></Attempt>
        <Attempt id="2"/>
        <Attempt id="3"><RealTime>00:01:39</RealTime></Attempt>
      </AttemptHistory>
      <Segments>
        <Segment><Name>-Cave</Name><SegmentHistory>
          <Time id="1"><RealTime>00:00:40</RealTime><GameTime>00:00:35</GameTime></Time>
          <Time id="2"><RealTime>00:00:41</RealTime><GameTime>00:00:36</GameTime></Time>
          <Time id="-1"><RealTime>00:00:01</RealTime></Time>
        </SegmentHistory></Segment>
        <Segment><Name>{Forest}Exit</Name><BestSegmentTime><RealTime>00:00:50</RealTime><GameTime>00:00:45</GameTime></BestSegmentTime></Segment>
      </Segments>`);
    const real = parseLss(xml);
    expect(real.segments).toEqual(["Cave", "Exit"]);
    expect(real.attempts[0]).toMatchObject({ started: "2026-12-01T19:02:11Z", time: 100.5 });
    expect(real.attempts[1]).toMatchObject({ finished: false, segments: [41] });
    const game = parseLss(xml, { gameTime: true });
    expect(game.attempts.map((a) => a.id)).toEqual([1, 2]);
    expect(game).toMatchObject({ golds: [null, 45], timing: "game" });
  });

  it("explains files it cannot read", () => {
    expect(() => parseLss("<Run><Segments>")).toThrow("Not valid XML");
    expect(() => parseLss("<Other/>")).toThrow("Not a LiveSplit file");
    expect(() => parseLss(run("<Segments/>"))).toThrow("no segments");
    expect(() => parseLss(run("<Segments><Segment><Name>A</Name></Segment></Segments>"), { gameTime: true })).toThrow("no Game Time");
    expect(() => parseTime("soon")).toThrow("Unrecognised time");
    expect(() => parseTime(`${"9".repeat(400)}:00:00`)).toThrow("too large");
    expect(parseTime("1.02:00:00")).toBe(93600);
  });
});
