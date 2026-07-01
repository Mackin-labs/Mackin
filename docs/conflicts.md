# Conflict detection

Mackin automatically identifies contradictions between agents in the same session. This page explains the three detection strategies and when each one fires.

## When to use conflict detection

Call `memory.conflicts()` when:

- Multiple agents have written entries and you want to check alignment before proceeding
- You're building a synthesis step that needs to resolve disagreements
- You want to flag entries that need human review

## The three detection paths

### Path 1: Tag overlap + confidence gap

**Condition:** Two entries share at least one tag AND have a confidence delta > 0.3 AND their decision text has low word overlap (Jaccard similarity < 0.5).

**What this catches:** Two agents addressed the same topic but came to different conclusions with meaningfully different certainty levels.

**Example:**
```
Agent A: decision="market growing at 29% CAGR" confidence=0.9 tags=["growth"]
Agent B: decision="market growth slowing to 15%"  confidence=0.5 tags=["growth"]
→ Conflict: overlapping tags, confidence delta 0.4, different decisions
```

### Path 2: High semantic similarity + different decisions

**Condition:** The embeddings of two entries have cosine similarity > 0.95 AND their decision text has low word overlap.

**What this catches:** Two agents answered the same question (high embedding similarity means the decision + reasoning text is semantically about the same thing) but gave different answers.

**Example:**
```
Agent A: "primary risk is regulatory uncertainty" (embedded)
Agent B: "primary risk is supply chain disruption" (embedded)
→ Both entries are about "primary risk" (high semantic similarity) but identify different risks
```

### Path 3: Near-identical framing, different values

**Condition:** Two entries are from different agents AND their decision text has Jaccard word similarity > 0.7 (nearly identical phrasing) but < 1.0 (not exactly the same) AND they share at least one tag.

**What this catches:** The classic "$47B vs $52B" case. Agents used almost the same sentence structure but plugged in different numbers or conclusions.

**Example:**
```
Agent A: "EV charging market size is $47B in 2024"
Agent B: "EV charging market size is $52B in 2024"
→ Similarity 0.8 (nearly identical framing), different specific values
```

## Topic filtering

When you call `memory.conflicts({ topic: "market size" })`, Mackin first narrows the entries to those relevant to the topic:

1. Embeds the topic string
2. Computes similarity between topic embedding and all entry embeddings
3. Keeps entries in the top tier (above 60% of the highest similarity score)
4. Runs conflict detection only on the filtered set

This prevents unrelated entries from being compared. Without a topic filter, all entries in the session are compared pairwise.

## Return format

Each conflict is returned as:

```typescript
{
  entry_a: ReasoningEntry,  // full entry object
  entry_b: ReasoningEntry,  // full entry object
  reason: string            // human-readable explanation of why this is a conflict
}
```

The `reason` string tells you which detection path triggered and the specific metrics (e.g., "confidence delta of 0.35" or "semantic similarity 0.97").

## Limitations

- Conflict detection is pairwise — O(n²) over entries. Fine for sessions with < 500 entries. For larger sessions, use topic filtering to narrow the comparison set.
- Hash-based embeddings (no API key) produce less accurate similarity scores. Path 2 may miss conflicts or produce false positives. Use Claude embeddings for production accuracy.
- Only detects conflicts within a single session. Cross-session conflict detection is not yet supported.
