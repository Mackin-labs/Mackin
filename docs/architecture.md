# Architecture

## Design decisions

### Why SQLite?

Mackin targets local-first development. When you're prototyping a multi-agent system, the last thing you want is to set up Postgres, run Docker, manage connection strings. SQLite gives you:

- Zero config (one file, no server process)
- Portable (copy the .db file and you have your data)
- Fast for the scale we're targeting (< 10,000 entries per session)
- WAL mode for concurrent reads during agent writes

The tradeoff: no built-in vector indexing, so semantic search is O(n) per session. Acceptable for v0. Pluggable backends are planned.

### Why store embeddings as JSON?

Simplicity. A JSON float array in a TEXT column is:

- Readable (you can inspect it with any SQLite viewer)
- Portable (no binary format dependencies)
- Good enough (64 floats × 8 bytes = 512 bytes per entry, negligible)

A proper vector column type (like in pgvector) would be better for large-scale deployments. That's the Postgres backend story.

### Why hash-based embeddings as default?

The goal is zero-config. If you need an API key to use Mackin at all, adoption drops significantly. The hash-based embeddings provide:

- Deterministic results (same text → same embedding, always)
- No network calls (fast, works offline)
- Reasonable quality for filtering-first workflows (where semantic search is the fallback, not the primary path)

When real embeddings matter (pure semantic search, high-quality conflict detection), users set `ANTHROPIC_API_KEY` and get Claude-powered embeddings automatically.

### Why not a vector database?

For v0, adding Pinecone/Weaviate/Qdrant would:

- Add infrastructure requirements (exactly what we're avoiding)
- Add latency (network round-trip for every read)
- Add cost (most vector DBs are paid)
- Not meaningfully improve results for sessions with < 10,000 entries

In-process cosine similarity over 10,000 64-dim vectors takes < 5ms. That's fast enough.

### Why immutable entries?

Reasoning traces should be append-only. If Agent A writes "use source X" and Agent B reads it, then Agent A changes its mind, Agent B's downstream reasoning is now based on retracted information. Immutability means:

- Traces are reliable audit logs
- Conflict detection can trust that both entries represent genuine agent reasoning
- No race conditions on concurrent writes

If an agent changes its mind, it writes a new entry. The old one remains as historical context.

## Data flow

```
Agent write() call
       │
       ▼
┌──────────────┐
│  Embed text  │  decision + " " + reasoning → 64-dim vector
└──────┬───────┘
       │
       ▼
┌──────────────┐
│  SQLite      │  INSERT into reasoning_entries
│  (WAL mode)  │  
└──────────────┘

Agent read() call
       │
       ▼
┌──────────────────┐
│  Structured      │  SQL WHERE clause on tags, confidence, agent, time
│  filter          │
└──────┬───────────┘
       │
       │  if results < 3 AND semantic_query provided
       ▼
┌──────────────────┐
│  Semantic        │  Embed query → cosine similarity vs all session entries
│  fallback        │
└──────┬───────────┘
       │
       ▼
    Results (merged, deduplicated, limited)
```

## Module responsibilities

| Module | Responsibility |
|--------|---------------|
| `types.ts` | Interface definitions. No logic. |
| `embeddings.ts` | Generate embeddings (Claude API or hash). Cosine similarity computation. |
| `storage.ts` | SQLite operations. Schema creation, CRUD, indexed queries. |
| `retrieval.ts` | Hybrid retrieval logic. Conflict detection algorithms. |
| `index.ts` | `MackinStore` class. Wires modules together. Public API surface. |

Each module has a single concern and could be swapped independently (e.g., replace `storage.ts` with a Postgres implementation without touching retrieval logic).
