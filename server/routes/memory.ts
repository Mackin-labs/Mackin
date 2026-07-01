import { Router } from "express";
import { Storage, Retrieval, embed } from "mackin";

function isStringArray(val: unknown): val is string[] {
  return Array.isArray(val) && val.every((v) => typeof v === "string");
}

function validateConfidence(val: unknown): number | null {
  if (val === undefined || val === null) return 0.5;
  const num = Number(val);
  if (!isFinite(num) || num < 0 || num > 1) return null;
  return num;
}

export function memoryRouter(storage: Storage, retrieval: Retrieval): Router {
  const router = Router();

  router.post("/:id/write", async (req, res) => {
    try {
      const sessionId = req.params.id as string;
      const session = storage.getSession(sessionId);
      if (!session) {
        res.status(404).json({ error: "Session not found" });
        return;
      }

      const { agent, decision, reasoning, alternatives_considered, confidence, flags, tags } =
        req.body;

      if (!agent || typeof agent !== "string") {
        res.status(400).json({ error: "agent must be a non-empty string" });
        return;
      }
      if (!decision || typeof decision !== "string") {
        res.status(400).json({ error: "decision must be a non-empty string" });
        return;
      }
      if (!reasoning || typeof reasoning !== "string") {
        res.status(400).json({ error: "reasoning must be a non-empty string" });
        return;
      }

      const parsedConfidence = validateConfidence(confidence);
      if (parsedConfidence === null) {
        res.status(400).json({ error: "confidence must be a number between 0 and 1" });
        return;
      }

      if (alternatives_considered !== undefined && !isStringArray(alternatives_considered)) {
        res.status(400).json({ error: "alternatives_considered must be an array of strings" });
        return;
      }
      if (flags !== undefined && !isStringArray(flags)) {
        res.status(400).json({ error: "flags must be an array of strings" });
        return;
      }
      if (tags !== undefined && !isStringArray(tags)) {
        res.status(400).json({ error: "tags must be an array of strings" });
        return;
      }

      const text = `${decision} ${reasoning}`;
      const embedding = await embed(text);

      const entry = storage.writeEntry(
        sessionId,
        agent,
        decision,
        reasoning,
        alternatives_considered,
        parsedConfidence,
        flags,
        tags,
        embedding
      );

      res.status(201).json(entry);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/:id/read", async (req, res) => {
    try {
      const sessionId = req.params.id as string;
      const session = storage.getSession(sessionId);
      if (!session) {
        res.status(404).json({ error: "Session not found" });
        return;
      }

      const { agent, filter, semantic_query, limit } = req.body;

      if (limit !== undefined && (typeof limit !== "number" || limit < 1 || limit > 1000)) {
        res.status(400).json({ error: "limit must be a number between 1 and 1000" });
        return;
      }

      if (filter) {
        if (filter.tags !== undefined && !isStringArray(filter.tags)) {
          res.status(400).json({ error: "filter.tags must be an array of strings" });
          return;
        }
        if (filter.confidence_min !== undefined) {
          const min = Number(filter.confidence_min);
          if (!isFinite(min) || min < 0 || min > 1) {
            res.status(400).json({ error: "filter.confidence_min must be between 0 and 1" });
            return;
          }
        }
      }

      if (semantic_query !== undefined && typeof semantic_query !== "string") {
        res.status(400).json({ error: "semantic_query must be a string" });
        return;
      }

      const results = await retrieval.read(sessionId, {
        agent: agent || "anonymous",
        filter,
        semantic_query,
        limit,
      });

      res.json({ entries: results, count: results.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/:id/conflicts", async (req, res) => {
    try {
      const sessionId = req.params.id as string;
      const session = storage.getSession(sessionId);
      if (!session) {
        res.status(404).json({ error: "Session not found" });
        return;
      }

      const topic = req.query.topic as string | undefined;
      const conflicts = await retrieval.conflicts(sessionId, topic);

      res.json({ conflicts, count: conflicts.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/:id/trace", (req, res) => {
    const sessionId = req.params.id as string;
    const session = storage.getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const entries = storage.getEntriesBySession(sessionId);
    res.json({ entries, count: entries.length });
  });

  return router;
}
