import { Storage } from "./storage.js";
import { Retrieval } from "./retrieval.js";
import { embed } from "./embeddings.js";
import type {
  MackinStoreOptions,
  WriteInput,
  ReadQuery,
  ConflictsQuery,
  ConflictPair,
  ReasoningEntry,
  Session,
} from "./types.js";

export class MackinStore {
  private storage: Storage;
  private retrieval: Retrieval;
  private sessionId: string;
  private apiKey?: string;

  constructor(options: MackinStoreOptions) {
    const dbPath = options.dbPath || "./mackin.db";
    this.sessionId = options.sessionId;
    this.apiKey = options.anthropicApiKey || process.env.ANTHROPIC_API_KEY;
    this.storage = new Storage(dbPath);
    this.retrieval = new Retrieval(this.storage, this.apiKey);
    this.storage.ensureSession(this.sessionId);
  }

  async write(input: WriteInput): Promise<ReasoningEntry> {
    const text = `${input.decision} ${input.reasoning}`;
    const embedding = await embed(text, this.apiKey);

    return this.storage.writeEntry(
      this.sessionId,
      input.agent,
      input.decision,
      input.reasoning,
      input.alternatives_considered,
      input.confidence ?? 0.5,
      input.flags,
      input.tags,
      embedding
    );
  }

  async read(query: ReadQuery): Promise<ReasoningEntry[]> {
    return this.retrieval.read(this.sessionId, query);
  }

  async conflicts(query?: ConflictsQuery): Promise<ConflictPair[]> {
    return this.retrieval.conflicts(this.sessionId, query?.topic);
  }

  async trace(): Promise<ReasoningEntry[]> {
    return this.storage.getEntriesBySession(this.sessionId);
  }

  getSession(): Session | null {
    return this.storage.getSession(this.sessionId);
  }

  close(): void {
    this.storage.close();
  }
}

export { Storage } from "./storage.js";
export { Retrieval } from "./retrieval.js";
export { embed, cosineSimilarity, hashEmbed } from "./embeddings.js";
export type {
  MackinStoreOptions,
  WriteInput,
  ReadQuery,
  ReadFilter,
  ConflictsQuery,
  ConflictPair,
  ReasoningEntry,
  Session,
} from "./types.js";
