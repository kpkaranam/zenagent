/**
 * EmbeddingService — generates dense vector embeddings via the OpenAI API.
 *
 * Uses the native `fetch` API (Node 18+) rather than the OpenAI SDK to keep
 * dependencies minimal. Supports batching large inputs automatically.
 *
 * Supported models:
 *   text-embedding-3-small  — 1536 dimensions (default, cheaper)
 *   text-embedding-3-large  — 3072 dimensions (higher quality)
 */
import { Injectable, Logger } from '@nestjs/common';

/** Dimensions per model identifier. */
const MODEL_DIMENSIONS: Record<string, number> = {
  'text-embedding-3-small': 1536,
  'text-embedding-3-large': 3072,
};

/** Default model when none is specified. */
const DEFAULT_MODEL = 'text-embedding-3-small';

/** Maximum texts per single API request (OpenAI limit is 2048; we use 100). */
const BATCH_SIZE = 100;

/** OpenAI embeddings endpoint. */
const OPENAI_EMBEDDINGS_URL = 'https://api.openai.com/v1/embeddings';

// ---------------------------------------------------------------------------
// Response shapes
// ---------------------------------------------------------------------------

interface OpenAIEmbeddingObject {
  object: 'embedding';
  index: number;
  embedding: number[];
}

interface OpenAIEmbeddingResponse {
  object: 'list';
  data: OpenAIEmbeddingObject[];
  model: string;
  usage: { prompt_tokens: number; total_tokens: number };
}

interface OpenAIErrorResponse {
  error: { message: string; type: string; code: string | null };
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  /**
   * Generate embeddings for an array of text strings.
   *
   * Automatically splits the input into batches of up to 100 texts per API
   * call and reassembles the results in the original order.
   *
   * @param texts  - Array of strings to embed.
   * @param model  - OpenAI model identifier (defaults to text-embedding-3-small).
   * @returns 2-D array where result[i] is the embedding vector for texts[i].
   * @throws Error if the API call fails or returns an error response.
   */
  async embed(texts: string[], model?: string): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const resolvedModel = model ?? DEFAULT_MODEL;
    const apiKey = this.resolveApiKey();

    // Split into batches
    const batches = this.batch(texts, BATCH_SIZE);

    this.logger.debug(
      `Embedding ${texts.length} texts in ${batches.length} batch(es) with model "${resolvedModel}"`,
    );

    const batchResults = await Promise.all(
      batches.map((batch) => this.callApi(batch, resolvedModel, apiKey)),
    );

    // Flatten batch results back into a single array preserving order
    return batchResults.flat();
  }

  /**
   * Get the embedding dimension for a given model.
   *
   * @param model - Model identifier.
   * @returns Number of dimensions (1536 for text-embedding-3-small, 3072 for large).
   * @throws Error for unknown models.
   */
  getDimensions(model: string): number {
    const dims = MODEL_DIMENSIONS[model];
    if (dims === undefined) {
      throw new Error(
        `Unknown embedding model: "${model}". Known models: ${Object.keys(MODEL_DIMENSIONS).join(', ')}`,
      );
    }
    return dims;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Make a single batch request to the OpenAI embeddings endpoint.
   *
   * @param texts - Batch of texts (max 100).
   * @param model - Model identifier.
   * @param apiKey - Bearer token.
   * @returns Ordered array of embedding vectors for this batch.
   */
  private async callApi(
    texts: string[],
    model: string,
    apiKey: string,
  ): Promise<number[][]> {
    const response = await fetch(OPENAI_EMBEDDINGS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ input: texts, model }),
    });

    if (!response.ok) {
      const errorBody = (await response.json().catch(() => ({
        error: { message: `HTTP ${response.status}` },
      }))) as OpenAIErrorResponse;

      throw new Error(
        `OpenAI embeddings API error ${response.status}: ${errorBody.error?.message ?? response.statusText}`,
      );
    }

    const data = (await response.json()) as OpenAIEmbeddingResponse;

    // Sort by index to guarantee order matches input (OpenAI may reorder)
    const sorted = [...data.data].sort((a, b) => a.index - b.index);
    return sorted.map((obj) => obj.embedding);
  }

  /**
   * Split an array into chunks of at most `size` elements.
   *
   * @param arr  - Input array.
   * @param size - Maximum elements per batch.
   * @returns Array of sub-arrays.
   */
  private batch<T>(arr: T[], size: number): T[][] {
    const batches: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
      batches.push(arr.slice(i, i + size));
    }
    return batches;
  }

  /**
   * Resolve the OpenAI API key from environment variables.
   *
   * Checks OPENAI_API_KEY first, then PLATFORM_OPENAI_API_KEY as a fallback.
   *
   * @throws Error if no key is configured.
   */
  private resolveApiKey(): string {
    const key = process.env.OPENAI_API_KEY ?? process.env.PLATFORM_OPENAI_API_KEY;
    if (!key) {
      throw new Error(
        'OpenAI API key not configured. Set OPENAI_API_KEY environment variable.',
      );
    }
    return key;
  }
}
