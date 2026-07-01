import { Router } from "express";
import { Storage, Retrieval, embed } from "mackin";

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

      if (!agent || !decision || !reasoning) {
        res.status(400).json({ error: "agent, decision, and reasoning are required" });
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
        confidence ?? 0.5,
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
