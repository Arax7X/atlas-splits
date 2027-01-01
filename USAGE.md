# Atlas Splits

Speedrun stats from your **LiveSplit** files. Import your `.lss` splits and see your personal best, sum of best, how much time each segment could still give you, where your runs get reset, and how you've improved run by run.

**[Open the live demo](https://arax7x.github.io/atlas-splits/)** (sample data for a made-up game)

## What you get

- **Overview:** personal best, sum of best segments, possible time save, last-10 average, median and finish rate.
- **Progress chart:** every finished run with your personal best as a step line. Hover a run for its time and date.
- **Attempts:** every attempt, filtered to all, finished or resets. Shows where each reset happened and how far each run was from your PB.
- **Segments:** best, average and PB time for each segment, the time you could save there, and how often runs end there.
- **Export CSV** of every attempt with per-segment times.
- **Several categories:** import as many `.lss` files as you like and switch between them.

## Use it with your own splits

The quickest way: press **Open your .lss file** on the page (also in the [live demo](https://arax7x.github.io/atlas-splits/)). The file is read in your browser, nothing is uploaded, and it is gone when you reload. Tick **Use Game Time** first for games that remove load times.

To keep your runs on the page, import them:

You need Python 3.10+ and Node.js 20+.

```bash
python3 collector/collect.py import ~/LiveSplit/MyGame-Any.lss   # add or update a category
python3 collector/collect.py list                                  # see what's imported
npm install --prefix web
npm run dev                                                        # http://localhost:3000
```

If your game removes load times, add `--game-time` to `import` to use LiveSplit's Game Time instead of Real Time. Runs recorded without Game Time are left out.

Importing the same game and category again replaces it, so re-import after each session. The importer reads only the file you give it and uses no extra Python packages. Your data is stored in `data/runs.json`.

To publish your own dashboard, fork the repo, import your splits, push, and turn on GitHub Pages (Settings → Pages → Source: GitHub Actions).

## How it works

| Part | What it does |
| --- | --- |
| `collector/lss.py` | Reads LiveSplit XML: attempts, final times and per-segment history. Ignores imported history, handles resets and keeps LiveSplit's saved best segments |
| `collector/collect.py` | Command line: `import` and `list` |
| `web/lib/stats.js` | Personal best, sum of best, time save, reset rates, progression and CSV |
| `web/components/` | The dashboard and the SVG progress chart |
| `scripts/make_examples.py` | Generates the sample `.lss` files in `examples/` |

The site is exported as static files at build time, so it can be hosted anywhere.

## Tests

```bash
npm test
```

## License

MIT

## Removing and consistency

```sh
python3 collector/collect.py remove "Game name" "Any%"
```

Dates are shown in your own time zone; the CSV keeps LiveSplit's UTC times.

The progress chart also works from the keyboard: Tab to it and use the arrow keys.

The overview shows the spread of the last ten finished runs; lower is steadier.

## Spreadsheet export

`python3 collector/collect.py export > attempts.csv` writes one row per attempt.
