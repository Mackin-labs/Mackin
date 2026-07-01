import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

function getClient(apiKey?: string): Anthropic | null {
  if (!apiKey && !process.env.ANTHROPIC_API_KEY) {
    return null;
  }
  if (!client) {
    client = new Anthropic({ apiKey: apiKey || process.env.ANTHROPIC_API_KEY });
  }
  return client;
}

export async function embed(text: string, apiKey?: string): Promise<number[]> {
  const anthropic = getClient(apiKey);

  if (anthropic) {
    try {
      const response = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 256,
        messages: [
          {
            role: "user",
            content: `Generate a semantic embedding representation for this text. Respond with only a JSON array of 64 floating point numbers between -1 and 1 that represent the semantic meaning: "${text}"`,
          },
        ],
      });

      const content = response.content[0];
      if (content.type === "text") {
        const parsed = JSON.parse(content.text);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(Number);
        }
      }
    } catch {
      // API unavailable — fall back to hash-based embedding
    }
  }

  return hashEmbed(text);
}

export function hashEmbed(text: string): number[] {
  const dims = 64;
  const embedding = new Array(dims).fill(0);
  const normalized = text.toLowerCase().replace(/[^\w\s]/g, " ");
  const words = normalized.split(/\s+/).filter(Boolean);

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let hash = 0;
    for (let j = 0; j < word.length; j++) {
      hash = ((hash << 5) - hash + word.charCodeAt(j)) | 0;
    }

    const idx1 = Math.abs(hash) % dims;
    const idx2 = Math.abs((hash * 31 + i) | 0) % dims;
    const idx3 = Math.abs((hash * 17 + word.length) | 0) % dims;

    embedding[idx1] += 1.0;
    embedding[idx2] += 0.5;
    embedding[idx3] += 0.25;

    // bigram context
    if (i > 0) {
      const bigramHash = ((hash << 3) + words[i - 1].length) | 0;
      const idx4 = Math.abs(bigramHash) % dims;
      embedding[idx4] += 0.3;
    }
  }

  // Normalize to unit vector
  const magnitude = Math.sqrt(embedding.reduce((sum, v) => sum + v * v, 0));
  if (magnitude > 0) {
    for (let i = 0; i < dims; i++) {
      embedding[i] /= magnitude;
    }
  }

  return embedding;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }

  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}
