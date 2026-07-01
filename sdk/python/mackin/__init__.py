from typing import Optional

from .storage import Storage
from .retrieval import Retrieval
from .embeddings import embed
from .types import (
    WriteInput,
    ReadQuery,
    ReadFilter,
    ConflictsQuery,
    ConflictPair,
    ReasoningEntry,
    Session,
)


class MackinStore:
    def __init__(
        self,
        session_id: str,
        db_path: str = "./mackin.db",
        anthropic_api_key: Optional[str] = None,
    ):
        self.session_id = session_id
        self.api_key = anthropic_api_key
        self._storage = Storage(db_path)
        self._retrieval = Retrieval(self._storage, self.api_key)
        self._initialized = False

    async def _ensure_init(self):
        if not self._initialized:
            await self._storage.ensure_session(self.session_id)
            self._initialized = True

    async def write(
        self,
        agent: str,
        decision: str,
        reasoning: str,
        alternatives_considered: Optional[list[str]] = None,
        confidence: float = 0.5,
        flags: Optional[list[str]] = None,
        tags: Optional[list[str]] = None,
    ) -> ReasoningEntry:
        await self._ensure_init()
        text = f"{decision} {reasoning}"
        embedding = await embed(text, self.api_key)

        return await self._storage.write_entry(
            session_id=self.session_id,
            agent_id=agent,
            decision=decision,
            reasoning=reasoning,
            alternatives_considered=alternatives_considered,
            confidence=confidence,
            flags=flags,
            tags=tags,
            embedding=embedding,
        )

    async def read(
        self,
        agent: str,
        filter: Optional[dict] = None,
        semantic_query: Optional[str] = None,
        limit: int = 10,
    ) -> list[ReasoningEntry]:
        await self._ensure_init()
        read_filter = ReadFilter(**filter) if filter else None
        query = ReadQuery(
            agent=agent,
            filter=read_filter,
            semantic_query=semantic_query,
            limit=limit,
        )
        return await self._retrieval.read(self.session_id, query)

    async def conflicts(self, topic: Optional[str] = None) -> list[ConflictPair]:
        await self._ensure_init()
        return await self._retrieval.conflicts(self.session_id, topic)

    async def trace(self) -> list[ReasoningEntry]:
        await self._ensure_init()
        return await self._storage.get_entries_by_session(self.session_id)

    async def close(self):
        await self._storage.close()


__all__ = [
    "MackinStore",
    "WriteInput",
    "ReadQuery",
    "ReadFilter",
    "ConflictsQuery",
    "ConflictPair",
    "ReasoningEntry",
    "Session",
]
