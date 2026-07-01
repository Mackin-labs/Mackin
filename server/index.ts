import express, { Request, Response, NextFunction } from "express";
import { Storage, Retrieval } from "mackin";
import { sessionsRouter } from "./routes/sessions.js";
import { memoryRouter } from "./routes/memory.js";

const PORT = parseInt(process.env.PORT || "3000", 10);
const DB_PATH = process.env.MACKIN_DB_PATH || "./mackin.db";
const API_KEY = process.env.MACKIN_API_KEY;

const app = express();
app.use(express.json());

function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!API_KEY) {
    next();
    return;
  }

  const provided = req.headers.authorization?.replace("Bearer ", "");
  if (provided !== API_KEY) {
    res.status(401).json({ error: "Invalid or missing API key. Set Authorization: Bearer <key>" });
    return;
  }
  next();
}

const storage = new Storage(DB_PATH);
const retrieval = new Retrieval(storage);

app.get("/health", (_req, res) => {
  res.json({ status: "ok", version: "0.1.0" });
});

app.use(authMiddleware);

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
      "GET /health": "Health check (no auth required)",
    },
  });
});

app.listen(PORT, () => {
  console.log(`Mackin server running on http://localhost:${PORT}`);
  if (API_KEY) {
    console.log("API key authentication enabled");
  } else {
    console.log("WARNING: No MACKIN_API_KEY set — server is unauthenticated");
  }
});

process.on("SIGINT", () => {
  storage.close();
  process.exit(0);
});
