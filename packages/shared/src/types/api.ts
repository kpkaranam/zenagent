/**
 * Standard API response envelope and error types shared across all API packages.
 * All platform API endpoints wrap their responses in `ApiResponse<T>`.
 */

// ---------------------------------------------------------------------------
// Pagination metadata
// ---------------------------------------------------------------------------

/** Pagination metadata included in list responses. */
export interface PaginationMeta {
  /** Current page number (1-based). */
  page: number;
  /** Maximum number of items per page. */
  perPage: number;
  /** Total number of items matching the query (across all pages). */
  total: number;
  /** Total number of pages available given `perPage`. */
  totalPages: number;
}

// ---------------------------------------------------------------------------
// API error
// ---------------------------------------------------------------------------

/**
 * Structured error payload returned when `ApiResponse.success` is `false`.
 * Machine-readable `code` values allow clients to branch on specific error
 * conditions without parsing human-readable `message` strings.
 */
export interface ApiError {
  /** Machine-readable error code (e.g. "AGENT_NOT_FOUND", "RATE_LIMIT_EXCEEDED"). */
  code: string;
  /** Human-readable description of the error. */
  message: string;
  /** Optional field-level validation errors or additional context. */
  details?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Response envelope
// ---------------------------------------------------------------------------

/**
 * Standard API response envelope.
 *
 * Success response:
 * ```json
 * { "success": true, "data": { ... } }
 * ```
 *
 * Error response:
 * ```json
 * { "success": false, "error": { "code": "NOT_FOUND", "message": "..." } }
 * ```
 *
 * Paginated list response:
 * ```json
 * { "success": true, "data": [...], "meta": { "page": 1, "perPage": 20, "total": 100, "totalPages": 5 } }
 * ```
 */
export interface ApiResponse<T> {
  /** `true` when the request succeeded, `false` when it failed. */
  success: boolean;
  /** Response payload, present when `success` is `true`. */
  data?: T;
  /** Error details, present when `success` is `false`. */
  error?: ApiError;
  /** Pagination metadata, present on list endpoints. */
  meta?: PaginationMeta;
}

// ---------------------------------------------------------------------------
// Cursor-based pagination (for high-volume endpoints like messages/events)
// ---------------------------------------------------------------------------

/** Cursor-based pagination metadata for high-throughput list endpoints. */
export interface CursorMeta {
  /** Cursor pointing to the next page of results, or null if on the last page. */
  nextCursor: string | null;
  /** Cursor pointing to the previous page of results, or null if on the first page. */
  prevCursor: string | null;
  /** Whether another page of results exists after the current one. */
  hasMore: boolean;
}

/** Cursor-paginated API response variant. */
export interface CursorApiResponse<T> {
  /** `true` when the request succeeded. */
  success: boolean;
  /** Response payload. */
  data?: T;
  /** Error details. */
  error?: ApiError;
  /** Cursor pagination metadata. */
  meta?: CursorMeta;
}
