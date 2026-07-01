import { Router } from "express";
import { Storage } from "mackin";

export function sessionsRouter(storage: Storage): Router {
  const router = Router();

  router.post("/", (req, res) => {
    try {
      const { id, name, metadata } = req.body;
      const session = storage.createSession(id, name, metadata);
      res.status(201).json(session);
    } catch (err: any) {
      if (err.message?.includes("UNIQUE constraint")) {
        res.status(409).json({ error: "Session already exists" });
      } else {
        res.status(500).json({ error: err.message });
      }
    }
  });

  router.get("/:id", (req, res) => {
    const session = storage.getSession(req.params.id as string);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(session);
  });

  router.delete("/:id", (req, res) => {
    const session = storage.getSession(req.params.id as string);
    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    storage.deleteSession(req.params.id as string);
    res.status(204).send();
  });

  return router;
}
