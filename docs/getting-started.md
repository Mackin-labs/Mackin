# Getting started

## Installation

**TypeScript/Node.js:**

```bash
npm install mackin
```

**Python:**

```bash
pip install mackin

# Optional: enable Claude-powered embeddings
pip install mackin[anthropic]
```

## Basic usage

The core workflow is: agents write reasoning entries, other agents read them.

### 1. Create a store

Every agent in a task shares the same session ID. That's how they find each other's reasoning.

```typescript
import { MackinStore } from 'mackin'

const memory = new MackinStore({
  sessionId: 'task-abc-123',  // shared across all agents in this task
  dbPath: './mackin.db',      // optional, defaults to ./mackin.db
})
```

### 2. Write reasoning

When your agent makes a decision, write it:

```typescript
await memory.write({
  agent: 'researcher',
  decision: 'use SEC 10-K over press release',
  reasoning: 'SEC filing is audited, press release is marketing copy. Filing was published 2 days ago.',
  alternatives_considered: ['company press release', 'analyst note from Goldman'],
  confidence: 0.91,
  flags: ['high_priority'],
  tags: ['source-selection', 'financial']
})
```

The `reasoning` field is the most important one. This is what other agents consume. Write it like you're explaining your thinking to a colleague who needs to build on your work.

### 3. Read context

When your agent needs to know what others decided:

```typescript
// Structured filter — fast, predictable
const entries = await memory.read({
  agent: 'writer',
  filter: {
    tags: ['source-selection'],
    confidence_min: 0.8
  },
  limit: 5
})

// Semantic search — when you don't know exact tags
const entries = await memory.read({
  agent: 'writer',
  semantic_query: 'what data sources were selected and why',
  limit: 5
})

// Both — structured filter first, semantic fills gaps
const entries = await memory.read({
  agent: 'writer',
  filter: { tags: ['financial'] },
  semantic_query: 'revenue estimates',
  limit: 5
})
```

### 4. Check for conflicts

```typescript
const conflicts = await memory.conflicts({ topic: 'market size' })

for (const c of conflicts) {
  console.log(`${c.entry_a.agentId} says: ${c.entry_a.decision}`)
  console.log(`${c.entry_b.agentId} says: ${c.entry_b.decision}`)
  console.log(`Conflict reason: ${c.reason}`)
}
```

### 5. Get full trace

```typescript
const trace = await memory.trace()
// Returns all entries in chronological order.
// Useful for debugging, audit trails, or building a summary.
```

## Without an API key

Mackin works without any API key. It uses a local hash-based embedding function for semantic search. This is less accurate than real embeddings but sufficient for most use cases where you're filtering by tags and confidence anyway.

To get better semantic search, set `ANTHROPIC_API_KEY` in your environment. Mackin will automatically use Claude for embedding generation.

## Next steps

- [Retrieval deep dive](./retrieval.md) — how the hybrid retrieval system works
- [Conflict detection](./conflicts.md) — how contradictions are found
- [REST API](./api.md) — using Mackin from any language via HTTP
