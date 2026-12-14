import { readFile } from "node:fs/promises";
import path from "node:path";

async function getMatches() {
  const file = path.join(process.cwd(), "..", "data", "matches.json");
  const data = await readFile(file, "utf8");
  return JSON.parse(data);
}

export default async function Page() {
  const matches = await getMatches();
  const best = Math.min(...matches.map((match) => match.timeSeconds));
  const average = matches.reduce((sum, match) => sum + match.timeSeconds, 0) / matches.length;

  function format(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainder = (seconds % 60).toFixed(2).padStart(5, "0");
    return `${minutes}:${remainder}`;
  }

  return (
    <main>
      <aside>
        <div className="brand"><span>A</span><strong>Atlas Splits</strong></div>
        <nav>
          <button className="active">Overview</button>
          <button>Matches</button>
          <button>Segments</button>
        </nav>
      </aside>
      <section className="content">
        <header>
          <div><p>Speedrun analytics</p><h1>Match overview</h1></div>
          <button>Export CSV</button>
        </header>
        <div className="metrics">
          <article><span>Best time</span><strong>{format(best)}</strong><small>Personal best</small></article>
          <article><span>Average</span><strong>{format(average)}</strong><small>{matches.length} matches</small></article>
          <article><span>Consistency</span><strong>{Math.round((1 - (Math.max(...matches.map((m) => m.timeSeconds)) - best) / average) * 100)}%</strong><small>Within run range</small></article>
        </div>
        <section className="table-card">
          <div className="table-heading"><h2>Recent matches</h2><span>All runs</span></div>
          <table>
            <thead><tr><th>Match</th><th>Category</th><th>Segments</th><th>Time</th><th>Result</th></tr></thead>
            <tbody>
              {matches.map((match) => (
                <tr key={match.id}>
                  <td><span className="match-id">#{match.id}</span>{match.date}</td>
                  <td>{match.category}</td>
                  <td>{match.segments}</td>
                  <td className="time">{format(match.timeSeconds)}</td>
                  <td><span className={match.result === "PB" ? "pb" : "clean"}>{match.result}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </section>
    </main>
  );
}
