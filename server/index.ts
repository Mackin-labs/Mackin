import express from "express";
import { Storage, Retrieval } from "mackin";
import { sessionsRouter } from "./routes/sessions.js";
import { memoryRouter } from "./routes/memory.js";

const PORT = parseInt(process.env.PORT || "3000", 10);
const DB_PATH = process.env.MACKIN_DB_PATH || "./mackin.db";

const app = express();
app.use(express.json());

const storage = new Storage(DB_PATH);
const retrieval = new Retrieval(storage);

app.use("/sessions", sessionsRouter(storage));
app.use("/sessions", memoryRouter(storage, retrieval));

app.get("/", (_req, res) => {
  res.json({
    name: "Mackin",
    version: "0.1.0",
    description: "Shared reasoning memory for parallel multi-agent systems",
    endpoints: {
      "POST /sessions": "Create a new session",
      "GET /sessions/:id": "Get session metadata",
      "POST /sessions/:id/write": "Write a reasoning entry",
      "POST /sessions/:id/read": "Read with filters + semantic query",
      "GET /sessions/:id/conflicts": "Detect contradictions between agents",
      "GET /sessions/:id/trace": "Full ordered reasoning trace",
      "DELETE /sessions/:id": "Delete session and all entries",
      "GET /health": "Health check",
    },
  });
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok", version: "0.1.0" });
});

app.listen(PORT, () => {
  console.log(`Mackin server running on http://localhost:${PORT}`);
});

process.on("SIGINT", () => {
  storage.close();
  process.exit(0);
});
