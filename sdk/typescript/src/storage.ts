import Database from "better-sqlite3";
import { v4 as uuidv4 } from "uuid";
import type { ReasoningEntry, Session } from "./types.js";

export class Storage {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.initialize();
  }

  private initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        name TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        metadata TEXT
      );

      CREATE TABLE IF NOT EXISTS reasoning_entries (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        decision TEXT NOT NULL,
        reasoning TEXT NOT NULL,
        alternatives_considered TEXT,
        confidence REAL DEFAULT 0.5,
        flags TEXT,
        tags TEXT,
        embedding TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES sessions(id)
      );

      CREATE INDEX IF NOT EXISTS idx_session ON reasoning_entries(session_id);
      CREATE INDEX IF NOT EXISTS idx_agent ON reasoning_entries(agent_id);
      CREATE INDEX IF NOT EXISTS idx_confidence ON reasoning_entries(confidence);
    `);
  }

  createSession(id?: string, name?: string, metadata?: Record<string, unknown>): Session {
    const sessionId = id || uuidv4();
    const stmt = this.db.prepare(
      "INSERT INTO sessions (id, name, metadata) VALUES (?, ?, ?)"
    );
    stmt.run(sessionId, name || null, metadata ? JSON.stringify(metadata) : null);

    return this.getSession(sessionId)!;
  }

  getSession(id: string): Session | null {
    const row = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as any;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
    };
  }

  deleteSession(id: string): void {
    this.db.prepare("DELETE FROM reasoning_entries WHERE session_id = ?").run(id);
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
  }

  ensureSession(id: string): void {
    const exists = this.db.prepare("SELECT 1 FROM sessions WHERE id = ?").get(id);
    if (!exists) {
      this.createSession(id);
    }
  }

  writeEntry(
    sessionId: string,
    agentId: string,
    decision: string,
    reasoning: string,
    alternativesConsidered?: string[],
    confidence: number = 0.5,
    flags?: string[],
    tags?: string[],
    embedding?: number[]
  ): ReasoningEntry {
    const id = uuidv4();
    this.ensureSession(sessionId);

    const stmt = this.db.prepare(`
      INSERT INTO reasoning_entries
        (id, session_id, agent_id, decision, reasoning, alternatives_considered, confidence, flags, tags, embedding)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      sessionId,
      agentId,
      decision,
      reasoning,
      alternativesConsidered ? JSON.stringify(alternativesConsidered) : null,
      confidence,
      flags ? JSON.stringify(flags) : null,
      tags ? JSON.stringify(tags) : null,
      embedding ? JSON.stringify(embedding) : null
    );

    return this.getEntry(id)!;
  }

  getEntry(id: string): ReasoningEntry | null {
    const row = this.db.prepare("SELECT * FROM reasoning_entries WHERE id = ?").get(id) as any;
    if (!row) return null;
    return this.rowToEntry(row);
  }

  getEntriesBySession(sessionId: string): ReasoningEntry[] {
    const rows = this.db
      .prepare("SELECT * FROM reasoning_entries WHERE session_id = ? ORDER BY created_at ASC")
      .all(sessionId) as any[];
    return rows.map(this.rowToEntry);
  }

  queryEntries(
    sessionId: string,
    opts: {
      tags?: string[];
      confidenceMin?: number;
      agentId?: string;
      createdAfter?: string;
      createdBefore?: string;
      limit?: number;
    }
  ): ReasoningEntry[] {
    let sql = "SELECT * FROM reasoning_entries WHERE session_id = ?";
    const params: any[] = [sessionId];

    if (opts.confidenceMin !== undefined) {
      sql += " AND confidence >= ?";
      params.push(opts.confidenceMin);
    }

    if (opts.agentId) {
      sql += " AND agent_id = ?";
      params.push(opts.agentId);
    }

    if (opts.createdAfter) {
      sql += " AND created_at > ?";
      params.push(opts.createdAfter);
    }

    if (opts.createdBefore) {
      sql += " AND created_at < ?";
      params.push(opts.createdBefore);
    }

    sql += " ORDER BY created_at DESC";

    // Don't apply SQL LIMIT when tags filter is active (tags are filtered in-memory)
    if (opts.limit && !(opts.tags && opts.tags.length > 0)) {
      sql += " LIMIT ?";
      params.push(opts.limit);
    }

    let rows = this.db.prepare(sql).all(...params) as any[];

    if (opts.tags && opts.tags.length > 0) {
      rows = rows.filter((row) => {
        const entryTags: string[] = row.tags ? JSON.parse(row.tags) : [];
        return opts.tags!.some((t) => entryTags.includes(t));
      });
    }

    if (opts.limit && opts.tags && opts.tags.length > 0) {
      rows = rows.slice(0, opts.limit);
    }

    return rows.map(this.rowToEntry);
  }

  private rowToEntry(row: any): ReasoningEntry {
    return {
      id: row.id,
      sessionId: row.session_id,
      agentId: row.agent_id,
      decision: row.decision,
      reasoning: row.reasoning,
      alternativesConsidered: row.alternatives_considered
        ? JSON.parse(row.alternatives_considered)
        : undefined,
      confidence: row.confidence,
      flags: row.flags ? JSON.parse(row.flags) : undefined,
      tags: row.tags ? JSON.parse(row.tags) : undefined,
      embedding: row.embedding ? JSON.parse(row.embedding) : undefined,
      createdAt: row.created_at,
    };
  }

  close(): void {
    this.db.close();
  }
}
