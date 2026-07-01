import { Storage } from "./storage.js";
import { embed, cosineSimilarity } from "./embeddings.js";
import type { ReasoningEntry, ReadQuery, ReadFilter, ConflictPair } from "./types.js";

const SEMANTIC_FALLBACK_THRESHOLD = 3;
const CONFLICT_SIMILARITY_HIGH = 0.95;
const CONFLICT_DECISION_SIMILARITY_LOW = 0.5;
const CONFLICT_CONFIDENCE_DELTA = 0.3;

export class Retrieval {
  constructor(
    private storage: Storage,
    private apiKey?: string
  ) {}

  async read(sessionId: string, query: ReadQuery): Promise<ReasoningEntry[]> {
    const limit = query.limit || 10;

    if (query.filter) {
      const results = this.structuredFilter(sessionId, query.filter, limit);
      if (results.length >= SEMANTIC_FALLBACK_THRESHOLD) {
        return results.slice(0, limit);
      }

      if (query.semantic_query) {
        const semanticResults = await this.semanticSearch(
          sessionId,
          query.semantic_query,
          limit
        );
        const merged = this.mergeResults(results, semanticResults, limit);
        return merged;
      }

      return results;
    }

    if (query.semantic_query) {
      return this.semanticSearch(sessionId, query.semantic_query, limit);
    }

    return this.storage.getEntriesBySession(sessionId).slice(0, limit);
  }

  private structuredFilter(
    sessionId: string,
    filter: ReadFilter,
    limit: number
  ): ReasoningEntry[] {
    return this.storage.queryEntries(sessionId, {
      tags: filter.tags,
      confidenceMin: filter.confidence_min,
      agentId: filter.agent_id,
      createdAfter: filter.created_after,
      createdBefore: filter.created_before,
      limit,
    });
  }

  private async semanticSearch(
    sessionId: string,
    query: string,
    limit: number
  ): Promise<ReasoningEntry[]> {
    const queryEmbedding = await embed(query, this.apiKey);
    const allEntries = this.storage.getEntriesBySession(sessionId);

    const scored = allEntries
      .filter((entry) => entry.embedding && entry.embedding.length > 0)
      .map((entry) => ({
        entry,
        score: cosineSimilarity(queryEmbedding, entry.embedding!),
      }))
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, limit).map((s) => s.entry);
  }

  private mergeResults(
    structured: ReasoningEntry[],
    semantic: ReasoningEntry[],
    limit: number
  ): ReasoningEntry[] {
    const seen = new Set(structured.map((e) => e.id));
    const merged = [...structured];

    for (const entry of semantic) {
      if (!seen.has(entry.id)) {
        merged.push(entry);
        seen.add(entry.id);
      }
    }

    return merged.slice(0, limit);
  }

  async conflicts(sessionId: string, topic?: string, maxResults: number = 50): Promise<ConflictPair[]> {
    let entries = this.storage.getEntriesBySession(sessionId);

    if (topic) {
      const topicEmbedding = await embed(topic, this.apiKey);
      const scored = entries
        .filter((entry) => entry.embedding)
        .map((entry) => ({
          entry,
          score: cosineSimilarity(topicEmbedding, entry.embedding!),
        }))
        .sort((a, b) => b.score - a.score);

      if (scored.length > 0) {
        const maxScore = scored[0].score;
        const threshold = maxScore * 0.6;
        entries = scored
          .filter((s) => s.score >= threshold)
          .map((s) => s.entry);
      }
    }

    // Build tag index to avoid full O(n^2) when possible
    const tagIndex = new Map<string, ReasoningEntry[]>();
    for (const entry of entries) {
      if (entry.tags) {
        for (const tag of entry.tags) {
          let group = tagIndex.get(tag);
          if (!group) {
            group = [];
            tagIndex.set(tag, group);
          }
          group.push(entry);
        }
      }
    }

    const conflicts: ConflictPair[] = [];
    const seen = new Set<string>();

    // Check tag-grouped pairs first (covers path 1 and path 3)
    for (const group of tagIndex.values()) {
      for (let i = 0; i < group.length && conflicts.length < maxResults; i++) {
        for (let j = i + 1; j < group.length && conflicts.length < maxResults; j++) {
          const pairKey = group[i].id < group[j].id
            ? `${group[i].id}:${group[j].id}`
            : `${group[j].id}:${group[i].id}`;
          if (seen.has(pairKey)) continue;
          seen.add(pairKey);

          const conflict = this.detectConflict(group[i], group[j]);
          if (conflict) conflicts.push(conflict);
        }
      }
    }

    // Check embedding-based conflicts (path 2) for entries with embeddings
    if (conflicts.length < maxResults) {
      const withEmbeddings = entries.filter((e) => e.embedding && e.embedding.length > 0);
      for (let i = 0; i < withEmbeddings.length && conflicts.length < maxResults; i++) {
        for (let j = i + 1; j < withEmbeddings.length && conflicts.length < maxResults; j++) {
          const pairKey = withEmbeddings[i].id < withEmbeddings[j].id
            ? `${withEmbeddings[i].id}:${withEmbeddings[j].id}`
            : `${withEmbeddings[j].id}:${withEmbeddings[i].id}`;
          if (seen.has(pairKey)) continue;
          seen.add(pairKey);

          const conflict = this.detectConflict(withEmbeddings[i], withEmbeddings[j]);
          if (conflict) conflicts.push(conflict);
        }
      }
    }

    return conflicts;
  }

  private detectConflict(a: ReasoningEntry, b: ReasoningEntry): ConflictPair | null {
    const tagsOverlap = this.hasTagOverlap(a.tags, b.tags);
    const confidenceDelta = Math.abs(a.confidence - b.confidence);
    const decisionSim = this.stringSimilarity(a.decision, b.decision);

    // Path 1: Same topic, different decisions, significant confidence gap
    if (tagsOverlap && confidenceDelta > CONFLICT_CONFIDENCE_DELTA) {
      if (decisionSim < CONFLICT_DECISION_SIMILARITY_LOW) {
        return {
          entry_a: a,
          entry_b: b,
          reason: `Same topic area (overlapping tags) but different decisions with confidence delta of ${confidenceDelta.toFixed(2)}`,
        };
      }
    }

    // Path 2: High embedding similarity but different decisions
    if (a.embedding && b.embedding) {
      const embeddingSim = cosineSimilarity(a.embedding, b.embedding);
      if (embeddingSim > CONFLICT_SIMILARITY_HIGH) {
        if (decisionSim < CONFLICT_DECISION_SIMILARITY_LOW) {
          return {
            entry_a: a,
            entry_b: b,
            reason: `High semantic similarity (${embeddingSim.toFixed(2)}) but different decisions (similarity: ${decisionSim.toFixed(2)})`,
          };
        }
      }
    }

    // Path 3: Same topic, very similar phrasing but different specific values
    // (e.g. "$47B" vs "$52B" — high word overlap but not identical)
    if (tagsOverlap && a.agentId !== b.agentId && decisionSim > 0.7 && decisionSim < 1.0) {
      if (a.decision !== b.decision) {
        return {
          entry_a: a,
          entry_b: b,
          reason: `Same topic, different agents, nearly identical framing but different conclusions (similarity: ${decisionSim.toFixed(2)})`,
        };
      }
    }

    return null;
  }

  private hasTagOverlap(tagsA?: string[], tagsB?: string[]): boolean {
    if (!tagsA || !tagsB) return false;
    return tagsA.some((t) => tagsB.includes(t));
  }

  private stringSimilarity(a: string, b: string): number {
    const wordsA = new Set(a.toLowerCase().split(/\s+/));
    const wordsB = new Set(b.toLowerCase().split(/\s+/));

    let intersection = 0;
    for (const word of wordsA) {
      if (wordsB.has(word)) intersection++;
    }

    const union = new Set([...wordsA, ...wordsB]).size;
    return union === 0 ? 0 : intersection / union;
  }
}
