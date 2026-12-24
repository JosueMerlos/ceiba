import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { isApiError } from "./api-error";

interface GlobalErrorHandlers {
  /** Expired session: the router goes to login keeping the path. */
  /** `fromSession`: the 401 came from GET /auth/session (nothing to discard and login must not request it again). */
  onUnauthorized(fromSession: boolean): void;
  /** Notifies the user (toast) of a failure no screen will show. */
  notify(error: unknown): void;
  /** `false` in tests: no retries. */
  retry?: false;
  /** Which query errors go to the error boundary. By default, the permission and not-found screens. */
  toErrorBoundary?: (error: Error) => boolean;
  /** Sees every failed query and mutation, whatever else happens to it. */
  onError?(error: unknown, queryKey?: readonly unknown[]): void;
}

const isSessionExpired = (error: unknown) =>
  isApiError(error) && error.status === 401 && error.code !== "auth.invalid_credentials";

const isForbiddenOrNotFound = (error: Error) =>
  isApiError(error) && (error.status === 403 || error.status === 404);

// A failed mutation notifies the user except for cases the form already shows: 400/422 (validation), 404 and 401
// (which goes to login). 403, 409, 429, 5xx and network failures do notify.
const shouldNotify = (error: unknown) =>
  !isApiError(error) || [403, 409, 429].includes(error.status) || error.status >= 500;

/**
 * QueryClient with the GLOBAL API error policy of an app:
 *  - 401 -> login (with return path); 403 and 404 on a query -> permission / not-found screen;
 *  - 409, 403, 429, 5xx and network on a mutation -> toast; 422 -> shown by the form.
 */
export function createQueryClient({
  onUnauthorized,
  notify,
  retry,
  toErrorBoundary = isForbiddenOrNotFound,
  onError,
}: GlobalErrorHandlers) {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        onError?.(error, query.queryKey);
        if (isSessionExpired(error)) onUnauthorized(query.queryKey[0] === "session");
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        onError?.(error);
        if (isSessionExpired(error)) return onUnauthorized(false);
        if (mutation.meta?.silent) return;
        if (shouldNotify(error)) notify(error);
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: retry ?? ((count, error) => !(isApiError(error) && error.status < 500) && count < 2),
        throwOnError: toErrorBoundary,
      },
    },
  });
}
