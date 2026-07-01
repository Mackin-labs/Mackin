from typing import Optional

from .storage import Storage
from .embeddings import embed, cosine_similarity
from .types import ReasoningEntry, ReadQuery, ReadFilter, ConflictPair

SEMANTIC_FALLBACK_THRESHOLD = 3
CONFLICT_SIMILARITY_HIGH = 0.95
CONFLICT_DECISION_SIMILARITY_LOW = 0.5
CONFLICT_CONFIDENCE_DELTA = 0.3


class Retrieval:
    def __init__(self, storage: Storage, api_key: Optional[str] = None):
        self.storage = storage
        self.api_key = api_key

    async def read(self, session_id: str, query: ReadQuery) -> list[ReasoningEntry]:
        limit = query.limit or 10

        if query.filter:
            results = await self._structured_filter(session_id, query.filter, limit)
            if len(results) >= SEMANTIC_FALLBACK_THRESHOLD:
                return results[:limit]

            if query.semantic_query:
                semantic_results = await self._semantic_search(
                    session_id, query.semantic_query, limit
                )
                return self._merge_results(results, semantic_results, limit)

            return results

        if query.semantic_query:
            return await self._semantic_search(session_id, query.semantic_query, limit)

        entries = await self.storage.get_entries_by_session(session_id)
        return entries[:limit]

    async def _structured_filter(
        self, session_id: str, filter: ReadFilter, limit: int
    ) -> list[ReasoningEntry]:
        return await self.storage.query_entries(
            session_id,
            tags=filter.tags,
            confidence_min=filter.confidence_min,
            agent_id=filter.agent_id,
            created_after=filter.created_after,
            created_before=filter.created_before,
            limit=limit,
        )

    async def _semantic_search(
        self, session_id: str, query: str, limit: int
    ) -> list[ReasoningEntry]:
        query_embedding = await embed(query, self.api_key)
        all_entries = await self.storage.get_entries_by_session(session_id)

        scored = []
        for entry in all_entries:
            if entry.embedding and len(entry.embedding) > 0:
                score = cosine_similarity(query_embedding, entry.embedding)
                scored.append((entry, score))

        scored.sort(key=lambda x: x[1], reverse=True)
        return [e for e, _ in scored[:limit]]

    def _merge_results(
        self,
        structured: list[ReasoningEntry],
        semantic: list[ReasoningEntry],
        limit: int,
    ) -> list[ReasoningEntry]:
        seen = {e.id for e in structured}
        merged = list(structured)

        for entry in semantic:
            if entry.id not in seen:
                merged.append(entry)
                seen.add(entry.id)

        return merged[:limit]

    async def conflicts(
        self, session_id: str, topic: Optional[str] = None
    ) -> list[ConflictPair]:
        entries = await self.storage.get_entries_by_session(session_id)

        if topic:
            topic_embedding = await embed(topic, self.api_key)
            scored = [
                (e, cosine_similarity(topic_embedding, e.embedding))
                for e in entries
                if e.embedding
            ]
            scored.sort(key=lambda x: x[1], reverse=True)
            if scored:
                max_score = scored[0][1]
                threshold = max_score * 0.6
                entries = [e for e, s in scored if s >= threshold]

        conflicts: list[ConflictPair] = []

        for i in range(len(entries)):
            for j in range(i + 1, len(entries)):
                a = entries[i]
                b = entries[j]
                conflict = self._detect_conflict(a, b)
                if conflict:
                    conflicts.append(conflict)

        return conflicts

    def _detect_conflict(
        self, a: ReasoningEntry, b: ReasoningEntry
    ) -> Optional[ConflictPair]:
        tags_overlap = self._has_tag_overlap(a.tags, b.tags)
        confidence_delta = abs(a.confidence - b.confidence)
        decision_sim = self._string_similarity(a.decision, b.decision)

        # Path 1: Same topic, different decisions, significant confidence gap
        if tags_overlap and confidence_delta > CONFLICT_CONFIDENCE_DELTA:
            if decision_sim < CONFLICT_DECISION_SIMILARITY_LOW:
                return ConflictPair(
                    entry_a=a,
                    entry_b=b,
                    reason=(
                        f"Same topic area (overlapping tags) but different decisions "
                        f"with confidence delta of {confidence_delta:.2f}"
                    ),
                )

        # Path 2: High embedding similarity but different decisions
        if a.embedding and b.embedding:
            embedding_sim = cosine_similarity(a.embedding, b.embedding)
            if embedding_sim > CONFLICT_SIMILARITY_HIGH:
                if decision_sim < CONFLICT_DECISION_SIMILARITY_LOW:
                    return ConflictPair(
                        entry_a=a,
                        entry_b=b,
                        reason=(
                            f"High semantic similarity ({embedding_sim:.2f}) but "
                            f"different decisions (similarity: {decision_sim:.2f})"
                        ),
                    )

        # Path 3: Same topic, very similar phrasing but different specific values
        if tags_overlap and a.agent_id != b.agent_id and 0.7 < decision_sim < 1.0:
            if a.decision != b.decision:
                return ConflictPair(
                    entry_a=a,
                    entry_b=b,
                    reason=(
                        f"Same topic, different agents, nearly identical framing "
                        f"but different conclusions (similarity: {decision_sim:.2f})"
                    ),
                )

        return None

    def _has_tag_overlap(
        self, tags_a: Optional[list[str]], tags_b: Optional[list[str]]
    ) -> bool:
        if not tags_a or not tags_b:
            return False
        return any(t in tags_b for t in tags_a)

    def _string_similarity(self, a: str, b: str) -> float:
        words_a = set(a.lower().split())
        words_b = set(b.lower().split())

        intersection = len(words_a & words_b)
        union = len(words_a | words_b)

        return intersection / union if union > 0 else 0.0
