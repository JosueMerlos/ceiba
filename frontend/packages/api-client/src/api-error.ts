import type { components } from "./schema";

/** An `application/problem+json` problem as defined by the contract (components.schemas.Problem). */
export type Problem = components["schemas"]["Problem"];
/** Per-field validation error (`errors[]` of a 422). */
export type FieldError = components["schemas"]["FieldError"];
/**
 * Machine-readable data of one error (`details`), present only on the errors that register it; each one's shape is its own
 * schema in the contract, so a caller narrows it by `code`.
 */
export type ProblemDetails = Readonly<Record<string, unknown>>;

/**
 * API error translated from a problem+json (RFC 9457). The front end decides what to do by `status` and `code` (stable
 * and translatable with i18n), never by `message`.
 *
 * An HTTP response that is NOT problem+json (a proxy 502, an HTML page) also ends up here, with `code: "http.<status>"`.
 * A network failure (no HTTP response) does NOT: `fetch` rejects with a `TypeError` that propagates as is; callers tell
 * `isApiError(error)` (the server answered) apart from a network error.
 */
export class ApiError extends Error {
  override readonly name = "ApiError";

  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    readonly errors: FieldError[] = [],
    readonly requestId?: string,
    readonly detail?: string,
    readonly type?: string,
    readonly instance?: string,
    readonly details?: ProblemDetails,
    /** Seconds the server asked to wait (`Retry-After`). */
    readonly retryAfter?: number,
  ) {
    super(title);
  }

  static from(response: Response, body: unknown): ApiError {
    if (isProblem(body)) {
      return new ApiError(
        response.status,
        body.code,
        body.title,
        body.errors ?? [],
        body.request_id,
        body.detail,
        body.type,
        body.instance,
        isDetails(body.details) ? body.details : undefined,
        Number(response.headers.get("Retry-After")) || undefined,
      );
    }
    return new ApiError(
      response.status,
      `http.${response.status}`,
      response.statusText || `HTTP ${response.status}`,
    );
  }

  static async fromResponse(response: Response): Promise<ApiError> {
    const body: unknown = await response.json().catch(() => undefined);
    return ApiError.from(response, body);
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

type ProblemBody = Problem & { errors?: FieldError[]; details?: unknown };

function isDetails(value: unknown): value is ProblemDetails {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isProblem(body: unknown): body is ProblemBody {
  if (typeof body !== "object" || body === null) return false;
  const candidate = body as Record<string, unknown>;
  return typeof candidate.code === "string" && typeof candidate.title === "string";
}
