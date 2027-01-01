import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Dashboard from "../components/Dashboard.jsx";

afterEach(cleanup);

const anyPct = {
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
const glitchless = { game: "Test Game", category: "Glitchless", segments: ["Only"], attempts: [{ id: 1, started: null, finished: true, time: 200, segments: [200] }] };

const setup = (categories = [anyPct, glitchless]) => ({ user: userEvent.setup(), ...render(<Dashboard categories={categories} />) });
const metric = (label) => within(document.querySelector(".metrics")).getByText(label).parentElement;

describe("Dashboard", () => {
  it("shows the key numbers for the first category", () => {
    setup();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Any%");
    expect(within(metric("Personal best")).getByText("1:35.00")).toBeTruthy();
    expect(within(metric("Personal best")).getByText("Attempt #3")).toBeTruthy();
    expect(within(metric("Sum of best")).getByText("1:32.00")).toBeTruthy();
    expect(within(metric("Sum of best")).getByText("0:03.00 possible time save")).toBeTruthy();
    expect(within(metric("Finished")).getByText("60%")).toBeTruthy();
  });

  it("lists recent attempts with resets and the gap to PB", () => {
    setup();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("#5");
    expect(rows[0].textContent).toContain("+0:02.00");
    expect(within(rows[1]).getByText("Reset at Woods")).toBeTruthy();
    expect(within(rows[2]).getByText("PB")).toBeTruthy();
    expect(within(rows[3]).getByText("Reset at Castle")).toBeTruthy();
  });

  it("shows a tooltip when hovering the chart", () => {
    setup();
    const hit = screen.getByTestId("chart-hit");
    hit.getBoundingClientRect = () => ({ left: 0, width: 720, top: 0, height: 260 });
    fireEvent.mouseMove(hit, { clientX: 370, clientY: 100 });
    const tip = screen.getByRole("status");
    expect(tip.textContent).toContain("1:35.00");
    expect(tip.textContent).toContain("New personal best");
    fireEvent.mouseLeave(hit);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps the tooltip inside the chart at both ends", () => {
    setup();
    const hit = screen.getByTestId("chart-hit");
    hit.getBoundingClientRect = () => ({ left: 0, width: 720, top: 0, height: 260 });
    for (const clientX of [64, 700]) {
      fireEvent.mouseMove(hit, { clientX, clientY: 100 });
      const { left, transform } = screen.getByRole("status").style;
      // The share moved back equals the share along the chart.
      expect(parseFloat(transform.match(/-([\d.]+)%/)[1])).toBeCloseTo(parseFloat(left), 1);
    }
  });

  it("shows every segment once when two share a name", async () => {
    const twice = { ...anyPct, category: "Twice", segments: ["Boss", "Boss", "End"] };
    const { user } = setup([twice, glitchless]);
    await user.click(screen.getByRole("button", { name: "Segments" }));
    await user.selectOptions(screen.getByRole("combobox"), "1");
    expect(screen.getAllByRole("row").slice(1).map((r) => r.firstChild.textContent)).toEqual(["Only"]);
  });

  it("says when the times are Game Time", () => {
    setup([{ ...anyPct, timing: "game" }]);
    expect(screen.getByText("Test Game · Game Time")).toBeTruthy();
  });

  it("filters the attempts view", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Attempts" }));
    expect(screen.getAllByRole("row")).toHaveLength(6);
    await user.click(screen.getByRole("button", { name: "Resets" }));
    expect(screen.getAllByRole("row")).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Finished" }));
    expect(screen.getAllByRole("row")).toHaveLength(4);
  });

  it("shows segment time saves and resets", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Segments" }));
    const woods = screen.getByRole("row", { name: /Woods/ });
    expect(woods.textContent).toContain("0:28.00");
    expect(woods.textContent).toContain("1 (20%)");
  });

  it("switches category", async () => {
    const { user } = setup();
    await user.selectOptions(screen.getByLabelText("Category"), "1");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Glitchless");
    expect(screen.getByText("Finish at least two runs to see progress.")).toBeTruthy();
  });

  it("exports the category as CSV", async () => {
    const blobs = [];
    URL.createObjectURL = vi.fn((b) => { blobs.push(b); return "blob:x"; });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(click.mock.contexts[0].download).toBe("test-game-any.csv");
    const text = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsText(blobs[0]); });
    expect(text.split("\n")[0]).toContain("Woods (s)");
    click.mockRestore();
  });

  it("names the CSV file after non-English game names too", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { user } = setup([{ ...glitchless, game: "ゼルダ", category: "Любой" }]);
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(click.mock.contexts[0].download).toBe("ゼルダ-любой.csv");
    click.mockRestore();
  });

  it("explains how to import when there's no data", () => {
    setup([]);
    expect(screen.getByRole("heading", { name: "No runs yet" })).toBeTruthy();
  });
});

describe("progress chart scale", () => {
  const chartOf = (...times) => {
    cleanup();
    setup([{ game: "G", category: "C", segments: ["A"], attempts: times.map((time, i) => ({ id: i + 1, started: null, finished: true, time, segments: [time] })) }]);
    const chart = screen.getByRole("img", { name: /Finished run times/ });
    return {
      lines: [...chart.querySelectorAll("line.grid")].map((l) => Number(l.getAttribute("y1"))),
      labels: [...chart.querySelectorAll("g > text.axis")].map((t) => t.textContent),
      runs: [...chart.querySelector("path").getAttribute("d").matchAll(/,([-\d.]+)/g)].map((m) => Number(m[1])),
    };
  };

  it("keeps the slowest run inside the plot", () => {
    const { lines, runs } = chartOf(101, 92, 96);
    expect(Math.min(...runs)).toBeGreaterThanOrEqual(Math.min(...lines));
    expect(Math.max(...runs)).toBeLessThanOrEqual(Math.max(...lines));
  });

  it("labels close finishes differently", () => {
    const { labels } = chartOf(100.6, 100.1);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain("1:40.2");
  });
});

describe("phone layout", () => {
  it("stacks the menu above the content and lets tables scroll", () => {
    // jsdom does no layout, so this checks that the rules are still there.
    const css = readFileSync("app/globals.css", "utf8");
    const phone = css.slice(css.indexOf("@media (max-width: 760px)"));
    expect(phone).toContain("main { grid-template-columns: minmax(0, 1fr);");
    expect(phone).toContain("overflow-x: auto;");
  });
});

describe("opening a .lss file in the page", () => {
  const lss = (name) => new File([readFileSync(`../examples/${name}.lss`)], `${name}.lss`);

  it("adds its category and shows it", async () => {
    const { user } = setup();
    await user.upload(screen.getByLabelText("Open your .lss file"), lss("lantern-quest-glitchless"));
    expect((await screen.findByRole("heading", { level: 1, name: "Glitchless" })).textContent).toBe("Glitchless");
    expect(screen.getByText("Lantern Quest (sample)")).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(3);
    // Opening it again replaces it instead of listing it twice.
    await user.upload(screen.getByLabelText("Open your .lss file"), lss("lantern-quest-glitchless"));
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("works when nothing has been imported yet, and says why a file is refused", async () => {
    const { user } = setup([]);
    await user.upload(screen.getByLabelText("Open your .lss file"), new File(["<Other/>"], "x.lss"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/x\.lss: Not a LiveSplit file/);
    await user.upload(screen.getByLabelText("Open your .lss file"), lss("lantern-quest-any"));
    expect(await screen.findByRole("heading", { level: 1, name: "Any%" })).toBeTruthy();
  });
});

describe("dates", () => {
  it("shows the day the run happened in the reader's time zone", () => {
    const zone = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      setup([{ ...anyPct, attempts: [{ id: 1, started: "2026-12-02T03:00:00Z", finished: true, time: 100, segments: [30, 40, 30] }] }]);
      expect(screen.getAllByRole("row")[1].textContent).toContain("2026-12-01");
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });
});

describe("long run times", () => {
  it("leaves room for labels with hours and fractions", () => {
    setup([{ ...anyPct, attempts: [
      { id: 1, started: null, finished: true, time: 93600.4, segments: [] },
      { id: 2, started: null, finished: true, time: 93600.1, segments: [] },
    ] }]);
    const label = [...document.querySelectorAll("svg text.axis")].find((t) => t.textContent.startsWith("26:00:00."));
    // Ten characters at the phone size of 19px are a little over 100 wide.
    expect(Number(label.getAttribute("x"))).toBeGreaterThan(100);
  });
});

describe("the chart and the keyboard", () => {
  it("steps through the runs with the arrow keys", () => {
    setup();
    const chart = screen.getByRole("img", { name: /Finished run times/ });
    expect(chart.getAttribute("tabindex")).toBe("0");
    const key = (k) => fireEvent.keyDown(chart, { key: k });
    const tip = () => screen.queryByRole("status")?.textContent;
    key("ArrowLeft");
    expect(tip()).toContain("Run 3");
    key("ArrowLeft");
    expect(tip()).toContain("Run 2");
    key("Home");
    key("ArrowLeft");
    expect(tip()).toContain("Run 1");
    key("End");
    expect(tip()).toContain("Run 3");
    fireEvent.blur(chart);
    expect(tip()).toBeUndefined();
  });
});

describe("the CSV download in Excel", () => {
  it("starts with the mark that says it is UTF-8", async () => {
    const blobs = [];
    URL.createObjectURL = vi.fn((b) => { blobs.push(b); return "blob:x"; });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Export CSV" }));
    const bytes = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result));
      reader.readAsArrayBuffer(blobs[0]);
    });
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    click.mockRestore();
  });
});
