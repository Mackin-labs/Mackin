import json
import uuid
from typing import Optional
import aiosqlite

from .types import ReasoningEntry, Session

SCHEMA = """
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
"""


class Storage:
    def __init__(self, db_path: str):
        self.db_path = db_path
        self._db: Optional[aiosqlite.Connection] = None

    async def _get_db(self) -> aiosqlite.Connection:
        if self._db is None:
            self._db = await aiosqlite.connect(self.db_path)
            self._db.row_factory = aiosqlite.Row
            await self._db.execute("PRAGMA journal_mode=WAL")
            await self._db.execute("PRAGMA foreign_keys=ON")
            await self._db.executescript(SCHEMA)
            await self._db.commit()
        return self._db

    async def create_session(
        self,
        id: Optional[str] = None,
        name: Optional[str] = None,
        metadata: Optional[dict] = None,
    ) -> Session:
        db = await self._get_db()
        session_id = id or str(uuid.uuid4())
        await db.execute(
            "INSERT INTO sessions (id, name, metadata) VALUES (?, ?, ?)",
            (session_id, name, json.dumps(metadata) if metadata else None),
        )
        await db.commit()
        return (await self.get_session(session_id))  # type: ignore

    async def get_session(self, id: str) -> Optional[Session]:
        db = await self._get_db()
        async with db.execute("SELECT * FROM sessions WHERE id = ?", (id,)) as cursor:
            row = await cursor.fetchone()
            if not row:
                return None
            return Session(
                id=row["id"],
                name=row["name"],
                created_at=row["created_at"] or "",
                metadata=json.loads(row["metadata"]) if row["metadata"] else None,
            )

    async def delete_session(self, id: str) -> None:
        db = await self._get_db()
        await db.execute("DELETE FROM reasoning_entries WHERE session_id = ?", (id,))
        await db.execute("DELETE FROM sessions WHERE id = ?", (id,))
        await db.commit()

    async def ensure_session(self, id: str) -> None:
        db = await self._get_db()
        async with db.execute("SELECT 1 FROM sessions WHERE id = ?", (id,)) as cursor:
            if not await cursor.fetchone():
                await self.create_session(id=id)

    async def write_entry(
        self,
        session_id: str,
        agent_id: str,
        decision: str,
        reasoning: str,
        alternatives_considered: Optional[list[str]] = None,
        confidence: float = 0.5,
        flags: Optional[list[str]] = None,
        tags: Optional[list[str]] = None,
        embedding: Optional[list[float]] = None,
    ) -> ReasoningEntry:
        db = await self._get_db()
        entry_id = str(uuid.uuid4())
        await self.ensure_session(session_id)

        await db.execute(
            """INSERT INTO reasoning_entries
                (id, session_id, agent_id, decision, reasoning,
                 alternatives_considered, confidence, flags, tags, embedding)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                entry_id,
                session_id,
                agent_id,
                decision,
                reasoning,
                json.dumps(alternatives_considered) if alternatives_considered else None,
                confidence,
                json.dumps(flags) if flags else None,
                json.dumps(tags) if tags else None,
                json.dumps(embedding) if embedding else None,
            ),
        )
        await db.commit()
        return (await self.get_entry(entry_id))  # type: ignore

    async def get_entry(self, id: str) -> Optional[ReasoningEntry]:
        db = await self._get_db()
        async with db.execute(
            "SELECT * FROM reasoning_entries WHERE id = ?", (id,)
        ) as cursor:
            row = await cursor.fetchone()
            if not row:
                return None
            return self._row_to_entry(row)

    async def get_entries_by_session(self, session_id: str) -> list[ReasoningEntry]:
        db = await self._get_db()
        async with db.execute(
            "SELECT * FROM reasoning_entries WHERE session_id = ? ORDER BY created_at ASC",
            (session_id,),
        ) as cursor:
            rows = await cursor.fetchall()
            return [self._row_to_entry(row) for row in rows]

    async def query_entries(
        self,
        session_id: str,
        tags: Optional[list[str]] = None,
        confidence_min: Optional[float] = None,
        agent_id: Optional[str] = None,
        created_after: Optional[str] = None,
        created_before: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> list[ReasoningEntry]:
        sql = "SELECT * FROM reasoning_entries WHERE session_id = ?"
        params: list = [session_id]

        if confidence_min is not None:
            sql += " AND confidence >= ?"
            params.append(confidence_min)

        if agent_id:
            sql += " AND agent_id = ?"
            params.append(agent_id)

        if created_after:
            sql += " AND created_at > ?"
            params.append(created_after)

        if created_before:
            sql += " AND created_at < ?"
            params.append(created_before)

        sql += " ORDER BY created_at DESC"

        if limit:
            sql += " LIMIT ?"
            params.append(limit)

        db = await self._get_db()
        async with db.execute(sql, params) as cursor:
            rows = await cursor.fetchall()

        entries = [self._row_to_entry(row) for row in rows]

        if tags:
            entries = [
                e
                for e in entries
                if e.tags and any(t in e.tags for t in tags)
            ]

        return entries

    def _row_to_entry(self, row) -> ReasoningEntry:
        return ReasoningEntry(
            id=row["id"],
            session_id=row["session_id"],
            agent_id=row["agent_id"],
            decision=row["decision"],
            reasoning=row["reasoning"],
            alternatives_considered=(
                json.loads(row["alternatives_considered"])
                if row["alternatives_considered"]
                else None
            ),
            confidence=row["confidence"],
            flags=json.loads(row["flags"]) if row["flags"] else None,
            tags=json.loads(row["tags"]) if row["tags"] else None,
            embedding=json.loads(row["embedding"]) if row["embedding"] else None,
            created_at=row["created_at"] or "",
        )

    async def close(self) -> None:
        if self._db:
            await self._db.close()
            self._db = None
