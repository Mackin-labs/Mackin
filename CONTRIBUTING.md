# Contributing to Mackin

## Setup

```bash
git clone https://github.com/HarrisSagiris/mackin.git
cd mackin
npm install
npm run build
npm test
```

## Project layout

```
sdk/typescript/     Core SDK (this is where most logic lives)
sdk/python/         Python mirror of the TypeScript SDK
server/             REST API wrapping the SDK
```

## Making changes

1. Fork and branch from `main`
2. Make your changes in `sdk/typescript/src/`
3. Run `npm run build` — must compile without errors
4. Run `npm test` — must pass
5. If you changed behavior, update the Python SDK to match
6. Submit a PR

## What we want help with

- Better embedding strategies (the hash-based local embeddings are basic)
- Storage backends beyond SQLite (Postgres, Turso, LibSQL)
- Performance optimization for large sessions (1000+ entries)
- More conflict detection heuristics
- Language SDKs (Go, Rust)
- Real-world usage examples and integrations

## Code style

- No comments unless the "why" is non-obvious
- No `any` in public-facing TypeScript APIs
- Python: async everywhere, type hints, Pydantic models
- Keep functions small and single-purpose
- Prefer clarity over cleverness

## Reporting bugs

Open an issue with:
- What you expected
- What happened instead
- Steps to reproduce
- Node version, OS

## License

Contributions are licensed under MIT.
