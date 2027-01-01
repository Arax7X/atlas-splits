// Reads a LiveSplit .lss file in the browser. It gives the same data as
// collector/lss.py, so the two must be changed together.

const TIME = /^(-)?(?:(\d+)\.)?(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/;

export function parseTime(text) {
  const value = (text ?? "").trim();
  if (!value) return null;
  const match = TIME.exec(value);
  if (!match) throw new Error(`Unrecognised time: ${value}`);
  const [, sign, days, hours, minutes, seconds] = match;
  const total = Number(days ?? 0) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  // The same files collector/lss.py refuses; such a time would be saved as null.
  if (!Number.isFinite(total)) throw new Error(`Time is too large: ${value.slice(0, 40)}`);
  return Math.round((sign ? -total : total) * 1000) / 1000;
}

// LiveSplit writes "12/01/2026 19:02:11" (UTC).
function iso(value) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec((value ?? "").trim());
  return m ? `${m[3]}-${m[1]}-${m[2]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
}

const children = (node, tag) => (node ? [...node.children].filter((c) => c.tagName === tag) : []);
const all = (node, ...path) => path.reduce((nodes, tag) => nodes.flatMap((n) => children(n, tag)), [node]);
const text = (node, tag) => (children(node, tag)[0]?.textContent ?? "").trim();
const timeOf = (node, timing) => (node ? parseTime(text(node, timing)) : null);
const realTimeOnly = (node) => text(node, "RealTime") !== "" && text(node, "GameTime") === "";
const idOf = (node) => (/^\s*-?\d+\s*$/.test(node.getAttribute("id") ?? "") ? Number(node.getAttribute("id")) : null);

// Drops LiveSplit's subsplit markers: "-Cave" and "{Forest}Exit" are layout hints.
function segmentName(raw, number) {
  const name = raw.trim();
  return name.replace(/^(?:-\s*|\{[^}]*\}\s*)/, "").trim() || name || `Segment ${number}`;
}

export function parseLss(source, { gameTime = false } = {}) {
  const timing = gameTime ? "GameTime" : "RealTime";
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Not valid XML.");
  const root = doc.documentElement;
  if (root.tagName !== "Run") throw new Error("Not a LiveSplit file: the root element should be <Run>.");

  const segmentNodes = all(root, "Segments", "Segment");
  if (!segmentNodes.length) throw new Error("The file has no segments.");

  // Attempts timed without Game Time cannot be compared with the others.
  const untimed = new Set();
  const history = segmentNodes.map((segment) => {
    const times = new Map();
    for (const t of all(segment, "SegmentHistory", "Time")) {
      const id = idOf(t);
      // LiveSplit uses ids <= 0 for imported or reset history.
      if (id === null || id <= 0) continue;
      times.set(id, timeOf(t, timing));
      if (gameTime && realTimeOnly(t)) untimed.add(id);
    }
    return times;
  });

  const attempts = [];
  for (const node of all(root, "AttemptHistory", "Attempt")) {
    const id = idOf(node);
    if (id === null) continue;
    const time = timeOf(node, timing);
    if (gameTime && time === null && (realTimeOnly(node) || untimed.has(id))) continue;
    const segments = history.map((h) => h.get(id) ?? null);
    // A reset attempt only reached the segments it has times for.
    while (time === null && segments.length && segments[segments.length - 1] === null) segments.pop();
    attempts.push({ id, started: iso(node.getAttribute("started")), finished: time !== null, time, segments });
  }
  attempts.sort((a, b) => a.id - b.id);

  const golds = segmentNodes.map((s) => timeOf(children(s, "BestSegmentTime")[0], timing));
  if (gameTime && golds.every((t) => t === null) && history.every((h) => [...h.values()].every((t) => t === null)) && attempts.every((a) => !a.finished)) {
    throw new Error("The file has no Game Time. Untick Game Time and open it again.");
  }
  return {
    game: text(root, "GameName") || "Unknown game",
    category: text(root, "CategoryName") || "Unknown category",
    segments: segmentNodes.map((s, i) => segmentName(text(s, "Name"), i + 1)),
    attempts,
    ...(golds.some((g) => g !== null) && { golds }),
    ...(gameTime && { timing: "game" }),
  };
}
