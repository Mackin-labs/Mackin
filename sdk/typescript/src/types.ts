export interface MackinStoreOptions {
  sessionId: string;
  dbPath?: string;
  anthropicApiKey?: string;
}

export interface ReasoningEntry {
  id: string;
  sessionId: string;
  agentId: string;
  decision: string;
  reasoning: string;
  alternativesConsidered?: string[];
  confidence: number;
  flags?: string[];
  tags?: string[];
  embedding?: number[];
  createdAt: string;
}

export interface WriteInput {
  agent: string;
  decision: string;
  reasoning: string;
  alternatives_considered?: string[];
  confidence?: number;
  flags?: string[];
  tags?: string[];
}

export interface ReadFilter {
  tags?: string[];
  confidence_min?: number;
  agent_id?: string;
  created_after?: string;
  created_before?: string;
}

export interface ReadQuery {
  agent: string;
  filter?: ReadFilter;
  semantic_query?: string;
  limit?: number;
}

export interface ConflictsQuery {
  topic?: string;
}

export interface ConflictPair {
  entry_a: ReasoningEntry;
  entry_b: ReasoningEntry;
  reason: string;
}

export interface Session {
  id: string;
  name?: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}
