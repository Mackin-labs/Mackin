# Retrieval

Mackin retrieves reasoning entries using a two-pass hybrid system. This page explains exactly what happens when you call `memory.read()`.

## The two passes

### Pass 1: Structured filter

If you provide a `filter` object, Mackin runs a SQL query against the entries table. This is fast, deterministic, and zero-hallucination-risk.

Supported filter fields:

| Field | What it does |
|-------|-------------|
| `tags` | Returns entries where at least one tag matches (OR logic) |
| `confidence_min` | Only entries with confidence >= this value |
| `agent_id` | Only entries from this specific agent |
| `created_after` | Only entries created after this timestamp |
| `created_before` | Only entries created before this timestamp |

These compose together (AND logic between fields). Example: `{ tags: ["finance"], confidence_min: 0.8 }` returns entries that have the "finance" tag AND confidence >= 0.8.

### Pass 2: Semantic fallback

This runs automatically when:

1. The structured filter returns fewer than 3 results, OR
2. You pass `semantic_query` without a `filter`

How it works:

1. Mackin embeds your `semantic_query` string (using Claude API if available, otherwise local hash function)
2. Computes cosine similarity between the query embedding and every stored entry's embedding
3. Returns the top-k entries by similarity score

This means even if you don't know the right tags, you can still find relevant entries by describing what you're looking for in natural language.

### Combined mode

When you pass both `filter` and `semantic_query`:

1. Structured filter runs first
2. If it returns >= 3 results, those are returned (semantic search doesn't run)
3. If it returns < 3 results, semantic results are merged in to fill the gap
4. Duplicates are removed (an entry found by both methods appears once)

## Embedding strategy

At write time, Mackin concatenates `decision + " " + reasoning` and embeds it. This combined text captures both what was decided and why, making it searchable by either aspect.

**With `ANTHROPIC_API_KEY` set:** Uses Claude to generate 64-dimensional semantic embeddings. Higher quality, captures meaning and nuance.

**Without API key:** Uses a deterministic hash-based function. Maps words to dimensions using character-level hashing with bigram context. Produces unit-normalized 64-dimensional vectors. Lower quality but deterministic and free.

## Ordering

- Structured filter results are ordered by `created_at DESC` (newest first)
- Semantic results are ordered by similarity score (most relevant first)
- Trace results are ordered by `created_at ASC` (chronological)

## Performance

All entries for a session are loaded into memory for semantic search. This is fine for sessions with up to ~10,000 entries. Beyond that, you'd want a proper vector index — which is on the roadmap as a pluggable backend.

Structured filters use SQL indexes on `session_id`, `agent_id`, and `confidence`, so they're fast regardless of session size.
