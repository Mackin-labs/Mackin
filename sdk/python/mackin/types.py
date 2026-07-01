from pydantic import BaseModel, Field
from typing import Optional


class WriteInput(BaseModel):
    agent: str
    decision: str
    reasoning: str
    alternatives_considered: Optional[list[str]] = None
    confidence: float = 0.5
    flags: Optional[list[str]] = None
    tags: Optional[list[str]] = None


class ReadFilter(BaseModel):
    tags: Optional[list[str]] = None
    confidence_min: Optional[float] = None
    agent_id: Optional[str] = None
    created_after: Optional[str] = None
    created_before: Optional[str] = None


class ReadQuery(BaseModel):
    agent: str
    filter: Optional[ReadFilter] = None
    semantic_query: Optional[str] = None
    limit: int = 10


class ConflictsQuery(BaseModel):
    topic: Optional[str] = None


class ReasoningEntry(BaseModel):
    id: str
    session_id: str
    agent_id: str
    decision: str
    reasoning: str
    alternatives_considered: Optional[list[str]] = None
    confidence: float = 0.5
    flags: Optional[list[str]] = None
    tags: Optional[list[str]] = None
    embedding: Optional[list[float]] = None
    created_at: str = ""


class ConflictPair(BaseModel):
    entry_a: ReasoningEntry
    entry_b: ReasoningEntry
    reason: str


class Session(BaseModel):
    id: str
    name: Optional[str] = None
    created_at: str = ""
    metadata: Optional[dict] = None
