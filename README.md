# Mackin

[![npm](https://img.shields.io/npm/v/mackin)](https://www.npmjs.com/package/mackin)
[![PyPI](https://img.shields.io/pypi/v/mackin)](https://pypi.org/project/mackin/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Shared reasoning memory for parallel multi-agent systems.

## What this solves

When you run multiple AI agents in parallel, they can't see each other's thinking. Agent B doesn't know what Agent A decided, why it decided it, or what alternatives it rejected. The typical solutions are bad:

- **Pass the full transcript** — bloats context windows, agents waste tokens parsing irrelevant text
- **Start blind** — agents duplicate work, contradict each other, miss context
- **Post-hoc merge** — you only catch conflicts after both agents are done

Mackin is a structured memory layer that sits between parallel agents. Agents write their reasoning as structured entries (decision, reasoning, alternatives, confidence). Other agents query what's relevant to them — filtered by topic, confidence, or semantic similarity. Conflicts are detected automatically.

## How it works

```
Agent A writes:                          Agent B reads:
┌─────────────────────────┐              ┌──────────────────────────────┐
│ decision: "use source X"│              │ query: tags=["source"]       │
│ reasoning: "more recent"│───► Mackin ──►│ result: structured entries   │
│ confidence: 0.9         │    (SQLite)  │ with reasoning attached      │
│ tags: ["source"]        │              └──────────────────────────────┘
└─────────────────────────┘
```

No vector database. No Redis. No Docker. Just a SQLite file.

## Install

```bash
npm install mackin
```

```bash
pip install mackin
```

No API key needed. Works locally out of the box.

Set `ANTHROPIC_API_KEY` to enable higher-quality semantic search via Claude (optional).

## Usage (TypeScript)

```typescript
import { MackinStore } from 'mackin'

// One store per task/session. All agents share the same session ID.
const memory = new MackinStore({ sessionId: 'task-123' })

// --- Agent A: write what you decided and why ---

await memory.write({
  agent: 'researcher',
  decision: 'use SEC 10-K filing as primary source',
  reasoning: 'Filed 3 days ago, audited financials, more reliable than press coverage',
  alternatives_considered: ['Bloomberg article', 'company press release'],
  confidence: 0.92,
  tags: ['source-selection', 'financial']
})

// --- Agent B: read what's relevant to your task ---

const context = await memory.read({
  agent: 'writer',
  filter: { tags: ['source-selection'], confidence_min: 0.8 },
  limit: 5
})
// Returns structured entries — not a transcript dump.
// Each entry has: decision, reasoning, alternatives, confidence, agent, timestamp.

// --- Detect contradictions between agents ---

const conflicts = await memory.conflicts({ topic: 'revenue estimate' })
// Returns pairs of entries where agents disagree, with explanation of why
// Mackin flags them as conflicts.

// --- Get full reasoning history ---

const trace = await memory.trace()
// All entries in chronological order. Useful for debugging or audit trails.
```

## Usage (Python)

```python
from mackin import MackinStore

memory = MackinStore(session_id="task-123")

# Write
await memory.write(
    agent="researcher",
    decision="use SEC 10-K filing as primary source",
    reasoning="Filed 3 days ago, audited financials, more reliable than press coverage",
    alternatives_considered=["Bloomberg article", "company press release"],
    confidence=0.92,
    tags=["source-selection", "financial"]
)

# Read
context = await memory.read(
    agent="writer",
    filter={"tags": ["source-selection"], "confidence_min": 0.8},
    limit=5
)

# Conflicts
conflicts = await memory.conflicts(topic="revenue estimate")

# Trace
trace = await memory.trace()
```

## Retrieval

Mackin uses a two-pass retrieval system:

**Pass 1 — Structured filter (always runs first):**
Filters entries by tag overlap, minimum confidence threshold, agent ID, or time range. Fast, deterministic, no surprises.

**Pass 2 — Semantic fallback (runs automatically when needed):**
If the structured filter returns fewer than 3 results, Mackin computes cosine similarity between your query and stored entry embeddings. Returns the most semantically relevant entries. This means you get useful results even when you don't know the exact tags to filter on.

You can also force semantic search by passing `semantic_query` without a `filter`.

## Conflict detection

Mackin finds contradictions using three signals:

1. **Tag overlap + confidence gap** — Two entries share tags (same topic area) but have a confidence delta > 0.3 and different decisions. One agent is very sure, the other isn't, and they disagree.

2. **High semantic similarity + different decisions** — The embeddings of two entries are nearly identical (same question being answered) but the decision text diverges. Same problem, different answers.

3. **Near-identical framing + different values** — Two entries from different agents have almost the same wording but differ in specific values (e.g. "$47B" vs "$52B"). Catches numerical disagreements that word-overlap metrics would miss.

## REST API

Start the server:

```bash
npm run start
# Runs on http://localhost:3000
```

All endpoints accept/return JSON.

### Create session

```
POST /sessions
Body: { "id": "my-session", "name": "Optional name" }
Response: { "id": "my-session", "name": "...", "createdAt": "..." }
```

### Write entry

```
POST /sessions/:id/write
Body: {
  "agent": "researcher",
  "decision": "what was decided",
  "reasoning": "why it was decided",
  "alternatives_considered": ["option B", "option C"],
  "confidence": 0.85,
  "flags": ["needs_review"],
  "tags": ["topic-a", "topic-b"]
}
Response: full entry object with generated ID and embedding
```

### Read entries

```
POST /sessions/:id/read
Body: {
  "agent": "writer",
  "filter": { "tags": ["topic-a"], "confidence_min": 0.7 },
  "semantic_query": "optional fallback query",
  "limit": 10
}
Response: { "entries": [...], "count": N }
```

### Get conflicts

```
GET /sessions/:id/conflicts?topic=optional+topic+filter
Response: { "conflicts": [{ "entry_a": {...}, "entry_b": {...}, "reason": "..." }], "count": N }
```

### Get trace

```
GET /sessions/:id/trace
Response: { "entries": [...in chronological order...], "count": N }
```

### Delete session

```
DELETE /sessions/:id
Response: 204 No Content
```

### Health check

```
GET /health
Response: { "status": "ok", "version": "0.1.0" }
```

## Configuration

| Environment variable | Purpose | Default |
|---------------------|---------|---------|
| `MACKIN_DB_PATH` | SQLite file location | `./mackin.db` |
| `ANTHROPIC_API_KEY` | Enables Claude-powered semantic embeddings | not set (uses local hash embeddings) |
| `PORT` | Server port | `3000` |

## Entry schema

Every reasoning entry stored in Mackin has this shape:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `agent` | string | yes | Which agent wrote this |
| `decision` | string | yes | What was decided |
| `reasoning` | string | yes | Why — this is the key field other agents consume |
| `alternatives_considered` | string[] | no | What was rejected and implicitly why |
| `confidence` | number (0-1) | no | How sure the agent is. Default 0.5 |
| `flags` | string[] | no | Signals for downstream agents (e.g. "verify_this", "uncertain") |
| `tags` | string[] | no | Topic labels used for structured filtering |

Entries are immutable once written. The store is append-only within a session.

## Storage

SQLite. One file. The schema:

```sql
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  name TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);

CREATE TABLE reasoning_entries (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  reasoning TEXT NOT NULL,
  alternatives_considered TEXT,  -- JSON array
  confidence REAL DEFAULT 0.5,
  flags TEXT,                    -- JSON array
  tags TEXT,                     -- JSON array
  embedding TEXT,                -- JSON float array
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);
```

Embeddings are stored as JSON arrays of floats directly in SQLite. Cosine similarity is computed in-process. This means zero infrastructure beyond the single `.db` file — at the cost of not scaling to millions of entries. That's fine for v0. Pluggable backends (Postgres, Turso) are on the roadmap.

## Project structure

```
mackin/
├── sdk/
│   ├── typescript/src/     Core SDK
│   │   ├── index.ts        MackinStore class
│   │   ├── types.ts        All TypeScript interfaces
│   │   ├── storage.ts      SQLite operations
│   │   ├── retrieval.ts    Hybrid retrieval + conflict detection
│   │   └── embeddings.ts   Embedding generation (Claude API or local hash)
│   └── python/mackin/      Python SDK (mirrors TypeScript exactly)
│       ├── __init__.py     MackinStore class
│       ├── types.py        Pydantic models
│       ├── storage.py      aiosqlite operations
│       ├── retrieval.py    Hybrid retrieval + conflict detection
│       └── embeddings.py   Embedding generation
├── server/                 REST API (Express)
│   ├── index.ts            Server setup + root route
│   └── routes/             Endpoint handlers
├── README.md
├── LICENSE                 MIT
└── CONTRIBUTING.md
```

## Development

```bash
git clone https://github.com/Mackin-labs/Mackin.git
cd mackin
npm install
npm run build
npm test            # 8 tests covering write, read, filter, semantic search, conflicts, trace
npm run start       # start the API server
```

## Roadmap

- Pluggable storage backends (Postgres, Turso, LibSQL)
- Pluggable embedding providers (OpenAI, Cohere, local models)
- Streaming conflict notifications (WebSocket)
- Session forking and merging
- Entry expiry and garbage collection
- Web dashboard for trace visualization
- Hosted API

## License

MIT
