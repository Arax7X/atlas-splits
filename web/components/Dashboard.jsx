"use client";

import { useMemo, useState } from "react";
import ProgressChart from "./ProgressChart.jsx";
import Day from "./Day.jsx";
import { parseLss } from "../lib/lss.js";
import { categoryKey, formatTime, progression, segmentStats, summarize, toCsv } from "../lib/stats.js";

const pct = (x) => `${Math.round(x * 100)}%`;

function download(name, text) {
  // The mark at the start tells Excel the file is UTF-8. Without it, segment
  // names outside plain English come out garbled.
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Metric({ label, value, note }) {
  return (
    <article>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function Overview({ category, summary, points }) {
  const recent = category.attempts.slice(-8).reverse();
  return (
    <>
      <div className="metrics">
        <Metric label="Consistency" value={summary.spread == null ? "—" : `± ${formatTime(summary.spread)}`} note="spread of recent finishes" />
        <Metric label="Personal best" value={formatTime(summary.pb)} note={summary.pbAttempt ? `Attempt #${summary.pbAttempt}` : "No finished runs yet"} />
        <Metric label="Sum of best" value={formatTime(summary.sumOfBest)} note={summary.possibleTimeSave != null ? `${formatTime(summary.possibleTimeSave)} possible time save` : "Needs a time for every segment"} />
        <Metric label="Last 10 average" value={formatTime(summary.recentAverage)} note={`Median of all runs ${formatTime(summary.median)}`} />
        <Metric label="Finished" value={pct(summary.completionRate)} note={`${summary.finished} of ${summary.attempts} attempts${summary.mostResets ? ` · most resets at ${summary.mostResets.name}` : ""}`} />
      </div>
      <section className="card">
        <div className="card-heading"><h2>Progress</h2><span>{points.length} finished runs</span></div>
        <ProgressChart points={points} />
      </section>
      <section className="card">
        <div className="card-heading"><h2>Recent attempts</h2><span>Newest first</span></div>
        <AttemptTable category={category} attempts={recent} pb={summary.pb} />
      </section>
    </>
  );
}

function AttemptTable({ category, attempts, pb }) {
  return (
    <table>
      <thead><tr><th>Attempt</th><th>Date</th><th>Result</th><th className="num">Time</th><th className="num">vs PB</th></tr></thead>
      <tbody>
        {attempts.map((a) => (
          <tr key={a.id}>
            <td><span className="match-id">#{a.id}</span></td>
            <td>{a.started ? <Day at={a.started} /> : "—"}</td>
            <td>
              {a.finished
                ? <span className={a.time === pb ? "pill pb" : "pill clean"}>{a.time === pb ? "PB" : "Finished"}</span>
                : <span className="pill reset">Reset at {category.segments[a.segments.length] ?? "end"}</span>}
            </td>
            <td className="num time">{a.finished ? formatTime(a.time) : "—"}</td>
            <td className="num">{a.finished && pb != null ? (a.time === pb ? "—" : formatTime(a.time - pb, { sign: true })) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Attempts({ category, pb }) {
  const [show, setShow] = useState("all");
  const list = category.attempts.filter((a) => show === "all" || (show === "finished" ? a.finished : !a.finished)).slice().reverse();
  return (
    <section className="card">
      <div className="card-heading">
        <h2>All attempts</h2>
        <div className="segmented" role="group" aria-label="Show attempts">
          {[["all", "All"], ["finished", "Finished"], ["reset", "Resets"]].map(([id, label]) => (
            <button key={id} aria-pressed={show === id} className={show === id ? "active" : ""} onClick={() => setShow(id)}>{label}</button>
          ))}
        </div>
      </div>
      <AttemptTable category={category} attempts={list} pb={pb} />
    </section>
  );
}

function Segments({ category }) {
  const rows = segmentStats(category);
  return (
    <section className="card">
      <div className="card-heading"><h2>Segments</h2><span>Where to find time</span></div>
      <table>
        <thead><tr><th>Segment</th><th className="num">Best</th><th className="num">Average</th><th className="num">In PB</th><th className="num">Time save</th><th className="num">Resets</th></tr></thead>
        <tbody>
          {rows.map((s, i) => (
            <tr key={i}>
              <td>{s.name}</td>
              <td className="num time">{formatTime(s.best)}</td>
              <td className="num">{formatTime(s.average)}</td>
              <td className="num">{formatTime(s.pbSplit)}</td>
              <td className="num">{s.timeSave != null ? formatTime(s.timeSave) : "—"}</td>
              <td className="num">{s.resets ? `${s.resets} (${pct(s.resetRate)})` : "0"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function readText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The file couldn't be read."));
    reader.readAsText(file);
  });
}

// Reads the file on this computer only; nothing is sent anywhere or saved.
function OpenFile({ onOpen }) {
  const [gameTime, setGameTime] = useState(false);
  const [error, setError] = useState("");
  const open = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      onOpen(parseLss(await readText(file), { gameTime }));
      setError("");
    } catch (e) {
      setError(`${file.name}: ${e.message}`);
    }
  };
  return (
    <div className="open-file">
      <label className="open-button">
        Open your .lss file
        <input type="file" accept=".lss" onChange={open} />
      </label>
      <label className="game-time">
        <input type="checkbox" checked={gameTime} onChange={(e) => setGameTime(e.target.checked)} />
        Use Game Time
      </label>
      <p>The file stays in your browser.</p>
      {error && <p className="open-error" role="alert">{error}</p>}
    </div>
  );
}

export default function Dashboard({ categories: published }) {
  const [categories, setCategories] = useState(published);
  const [index, setIndex] = useState(0);
  const [view, setView] = useState("overview");
  const category = categories[index];
  const summary = useMemo(() => (category ? summarize(category) : null), [category]);
  const points = useMemo(() => (category ? progression(category) : []), [category]);

  // The same game and category replaces the one shown, as the importer does.
  const openCategory = (opened) => {
    const at = categories.findIndex((c) => categoryKey(c) === categoryKey(opened));
    setCategories(at < 0 ? [...categories, opened] : categories.map((c, i) => (i === at ? opened : c)));
    setIndex(at < 0 ? categories.length : at);
  };

  if (!category) {
    return (
      <main className="no-data">
        <h1>No runs yet</h1>
        <p>Open a LiveSplit file here, or import it for good with <code>python3 collector/collect.py import my-splits.lss</code>, then reload.</p>
        <OpenFile onOpen={openCategory} />
      </main>
    );
  }

  const slug = categoryKey(category).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  const fileName = `${slug || "runs"}.csv`;

  return (
    <main>
      <aside>
        <div className="brand"><span aria-hidden="true">A</span><strong>Atlas Splits</strong></div>
        <nav aria-label="Views">
          {[["overview", "Overview"], ["attempts", "Attempts"], ["segments", "Segments"]].map(([id, label]) => (
            <button key={id} className={view === id ? "active" : ""} aria-current={view === id ? "page" : undefined} onClick={() => setView(id)}>{label}</button>
          ))}
        </nav>
        <label className="picker">
          <span>Category</span>
          <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
            {categories.map((c, i) => <option key={categoryKey(c)} value={i}>{c.category} · {c.game}</option>)}
          </select>
        </label>
        <OpenFile onOpen={openCategory} />
      </aside>
      <section className="content">
        <header>
          <div><p>{category.game}{category.timing === "game" ? " · Game Time" : ""}</p><h1>{category.category}</h1></div>
          <button onClick={() => download(fileName, toCsv(category))}>Export CSV</button>
        </header>
        {view === "overview" && <Overview category={category} summary={summary} points={points} />}
        {view === "attempts" && <Attempts category={category} pb={summary.pb} />}
        {view === "segments" && <Segments category={category} />}
      </section>
    </main>
  );
}
