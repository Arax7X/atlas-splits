// Statistics for one game category imported from LiveSplit.

export function formatTime(seconds, { sign = false, decimals = 2 } = {}) {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const neg = seconds < 0;
  // Round first, so 59.999 carries into the next minute.
  const scale = 10 ** decimals;
  let s = Math.round(Math.abs(seconds) * scale) / scale;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const sec = decimals ? s.toFixed(decimals).padStart(3 + decimals, "0") : String(Math.round(s)).padStart(2, "0");
  const body = h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  return `${neg ? "−" : sign ? "+" : ""}${body}`;
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function finishedAttempts(category) {
  return category.attempts.filter((a) => a.finished && Number.isFinite(a.time));
}

// Each finished run, marking the ones that set a new personal best at the time.
export function progression(category) {
  let best = Infinity;
  return finishedAttempts(category).map((a, i) => {
    const isPb = a.time < best;
    if (isPb) best = a.time;
    return { n: i + 1, id: a.id, time: a.time, started: a.started, isPb, bestSoFar: best };
  });
}

// After a skipped split, LiveSplit stores the time of both segments on the later one,
// so it says nothing about that segment on its own.
const ownTime = (attempt, i) =>
  Number.isFinite(attempt.segments[i]) && (i === 0 || Number.isFinite(attempt.segments[i - 1])) ? attempt.segments[i] : null;

export function segmentStats(category) {
  const finished = finishedAttempts(category);
  const pbRun = finished.reduce((b, a) => (!b || a.time < b.time ? a : b), null);
  return category.segments.map((name, i) => {
    const times = category.attempts.map((a) => ownTime(a, i)).filter((t) => t != null);
    // A run reached segment i if it completed every segment before it.
    const reached = category.attempts.filter((a) => a.segments.length >= i).length;
    const resets = category.attempts.filter((a) => !a.finished && a.segments.length === i).length;
    // LiveSplit keeps the best segment even after the run that set it is deleted.
    const known = [...times, category.golds?.[i]].filter((t) => Number.isFinite(t));
    const best = known.length ? Math.min(...known) : null;
    const pbSplit = pbRun ? ownTime(pbRun, i) : null;
    return {
      name,
      best,
      average: mean(times),
      pbSplit,
      timeSave: pbSplit != null && best != null ? pbSplit - best : null,
      completed: times.length,
      reached,
      resets,
      resetRate: reached ? resets / reached : 0,
    };
  });
}

export function summarize(category) {
  const finished = finishedAttempts(category);
  const times = finished.map((a) => a.time);
  const segs = segmentStats(category);
  const pb = times.length ? Math.min(...times) : null;
  const sumOfBest = segs.every((s) => s.best != null) ? segs.reduce((a, s) => a + s.best, 0) : null;
  const recent = times.slice(-10);
  return {
    attempts: category.attempts.length,
    finished: finished.length,
    completionRate: category.attempts.length ? finished.length / category.attempts.length : 0,
    pb,
    pbAttempt: pb != null ? finished.find((a) => a.time === pb).id : null,
    sumOfBest,
    possibleTimeSave: pb != null && sumOfBest != null ? pb - sumOfBest : null,
    median: median(times),
    recentAverage: mean(recent),
    recentCount: recent.length,
    // Standard deviation of the recent finishes: lower means steadier runs.
    spread: recent.length > 1 ? Math.sqrt(mean(recent.map((t) => (t - mean(recent)) ** 2))) : null,
    mostResets: segs.reduce((m, s) => (s.resets > (m?.resets ?? 0) ? s : m), null),
  };
}

export function categoryKey(category) {
  return `${category.game} — ${category.category}`;
}

function csvCell(value) {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(category) {
  const header = ["attempt", "started", "finished", "time_seconds", ...category.segments.map((n) => `${n} (s)`)];
  const rows = category.attempts.map((a) => [
    a.id,
    a.started ?? "",
    a.finished ? "yes" : "no",
    a.time ?? "",
    ...category.segments.map((_, i) => a.segments[i] ?? ""),
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}
