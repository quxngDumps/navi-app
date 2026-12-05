// One error type for everything the API client can fail with, so screens can map it to a localized message.
export type ApiErrorKind =
  | 'auth' // 401 from Caddy: wrong or missing login (empty, non-JSON body)
  | 'network' // no connection, DNS, TLS…
  | 'timeout' // no answer within the timeout
  | 'http' // other non-2xx; `message` is the server's {"error": …} text when there is one
  | 'parse'; // 2xx but the body was not the expected JSON

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  /** Seconds to wait before retrying (429 / 503 `Retry-After` or JSON `retry_after`). */
  readonly retryAfter: number | null;
  /** The whole error body, for errors that say more than a code (409 `already_accepted` names the owner). */
  readonly body: Record<string, unknown> | null;

  constructor(kind: ApiErrorKind, message: string, status: number | null = null, retryAfter: number | null = null, body: Record<string, unknown> | null = null) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.retryAfter = retryAfter;
    this.body = body;
  }

  /** The server's machine code (`read_only`, `bad_origin`, …) when it sent one; the same text as `message`. */
  get code(): string {
    return this.message;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;
