import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import * as fs from "fs";
import { MackinStore } from "./index.js";

const TEST_DB = "./test-mackin.db";

function cleanup() {
  if (fs.existsSync(TEST_DB)) {
    fs.unlinkSync(TEST_DB);
  }
}

describe("MackinStore", () => {
  let store: MackinStore;

  beforeEach(() => {
    cleanup();
    store = new MackinStore({ sessionId: "test-session", dbPath: TEST_DB });
  });

  afterEach(() => {
    store.close();
    cleanup();
  });

  test("write and read a reasoning entry", async () => {
    const entry = await store.write({
      agent: "researcher",
      decision: "use source A",
      reasoning: "it is more recent and authoritative",
      confidence: 0.9,
      tags: ["source-selection"],
    });

    assert.strictEqual(entry.agentId, "researcher");
    assert.strictEqual(entry.decision, "use source A");
    assert.strictEqual(entry.confidence, 0.9);
    assert.ok(entry.id);
    assert.ok(entry.embedding);
    assert.ok(entry.embedding.length > 0);
  });

  test("read with structured filter by tags", async () => {
    await store.write({
      agent: "a1",
      decision: "decision 1",
      reasoning: "reason 1",
      tags: ["finance", "data"],
      confidence: 0.8,
    });
    await store.write({
      agent: "a2",
      decision: "decision 2",
      reasoning: "reason 2",
      tags: ["tech"],
      confidence: 0.7,
    });
    await store.write({
      agent: "a3",
      decision: "decision 3",
      reasoning: "reason 3",
      tags: ["finance"],
      confidence: 0.6,
    });

    const results = await store.read({
      agent: "reader",
      filter: { tags: ["finance"] },
    });

    assert.strictEqual(results.length, 2);
    assert.ok(results.every((r) => r.tags?.includes("finance")));
  });

  test("read with confidence_min filter", async () => {
    await store.write({
      agent: "a1",
      decision: "high confidence",
      reasoning: "very sure",
      confidence: 0.95,
      tags: ["test"],
    });
    await store.write({
      agent: "a2",
      decision: "low confidence",
      reasoning: "not sure",
      confidence: 0.3,
      tags: ["test"],
    });

    const results = await store.read({
      agent: "reader",
      filter: { tags: ["test"], confidence_min: 0.8 },
    });

    assert.strictEqual(results.length, 1);
    assert.strictEqual(results[0].decision, "high confidence");
  });

  test("semantic search returns relevant results", async () => {
    await store.write({
      agent: "a1",
      decision: "use PostgreSQL for storage",
      reasoning: "relational data with complex joins",
      tags: ["database"],
    });
    await store.write({
      agent: "a2",
      decision: "deploy to AWS us-east-1",
      reasoning: "lowest latency for east coast users",
      tags: ["infrastructure"],
    });

    const results = await store.read({
      agent: "reader",
      semantic_query: "database choice for storage",
      limit: 1,
    });

    assert.strictEqual(results.length, 1);
    assert.strictEqual(results[0].decision, "use PostgreSQL for storage");
  });

  test("conflict detection finds contradictions", async () => {
    await store.write({
      agent: "agent-a",
      decision: "the market size is $47 billion",
      reasoning: "based on IEA report",
      confidence: 0.9,
      tags: ["market-size"],
    });
    await store.write({
      agent: "agent-b",
      decision: "the market size is $52 billion",
      reasoning: "based on bottom-up analysis",
      confidence: 0.75,
      tags: ["market-size"],
    });

    const conflicts = await store.conflicts({ topic: "market size" });

    assert.ok(conflicts.length >= 1);
    const c = conflicts[0];
    assert.ok(c.entry_a.agentId !== c.entry_b.agentId);
    assert.ok(c.reason.length > 0);
  });

  test("trace returns entries in chronological order", async () => {
    await store.write({ agent: "a1", decision: "first", reasoning: "r1" });
    await store.write({ agent: "a2", decision: "second", reasoning: "r2" });
    await store.write({ agent: "a3", decision: "third", reasoning: "r3" });

    const trace = await store.trace();

    assert.strictEqual(trace.length, 3);
    assert.strictEqual(trace[0].decision, "first");
    assert.strictEqual(trace[1].decision, "second");
    assert.strictEqual(trace[2].decision, "third");
  });

  test("works without API key (hash embeddings)", async () => {
    const entry = await store.write({
      agent: "test",
      decision: "test decision",
      reasoning: "test reasoning",
    });

    assert.ok(entry.embedding);
    assert.strictEqual(entry.embedding.length, 64);

    const magnitude = Math.sqrt(
      entry.embedding.reduce((sum, v) => sum + v * v, 0)
    );
    assert.ok(Math.abs(magnitude - 1.0) < 0.01, "embedding should be unit normalized");
  });

  test("alternatives and flags are stored correctly", async () => {
    const entry = await store.write({
      agent: "test",
      decision: "chose option A",
      reasoning: "better fit",
      alternatives_considered: ["option B", "option C"],
      flags: ["needs_review", "uncertain"],
    });

    assert.deepStrictEqual(entry.alternativesConsidered, ["option B", "option C"]);
    assert.deepStrictEqual(entry.flags, ["needs_review", "uncertain"]);
  });
});
