# Atlas Splits

![Web CI](https://github.com/Arax7X/atlas-splits/actions/workflows/node.yml/badge.svg)

Atlas Splits is an original Next.js match and split dashboard backed by a simple JSON data file.

## Structure

- `web/` Next.js dashboard
- `collector/collect.py` appends a demo match
- `data/matches.json` shared match data

## Development

```bash
npm install --prefix web
npm run dev
```

## Build

```bash
npm run build
```

The collector is intentionally local and deterministic, making it easy to replace with a real match source later.
