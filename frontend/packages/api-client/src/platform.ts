import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./api-error";
import { unwrap } from "./client";
import { useApiClient } from "./query";
import type { components } from "./schema";

/** What activating the second factor shows, once. */
export type PlatformEnrollment = components["schemas"]["PlatformEnrollment"];

// Operator sign-in of the back-office. Separate from the panel's: its own cookie, routes and cache key.

export const platformSessionKey = ["platform-session"] as const;

// The contract declares X-CSRF-Token as a required parameter; the client middleware replaces it with the real token.
const CSRF = { header: { "X-CSRF-Token": "" } };

/**
 * `null` = no session (the API answers 404). It is data and not an error, so that a later check that finds the session
 * gone replaces what was cached.
 */
export function usePlatformSessionQuery({ enabled = true }: { enabled?: boolean } = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: platformSessionKey,
    enabled,
    queryFn: async () => {
      try {
        return await unwrap(client.GET("/api/v1/platform/auth/session"));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    throwOnError: false,
    retryOnMount: false,
  });
}

// Every form below shows its own errors: no global notice.
export function usePlatformLoginMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: (credentials: { email: string; password: string }) =>
      unwrap(client.POST("/api/v1/platform/auth/login", { body: credentials })),
    meta: { silent: true },
  });
}

export function useVerifyMfaMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: { totp_code: string } | { backup_code: string }) =>
      unwrap(client.POST("/api/v1/platform/auth/mfa", { params: CSRF, body: code })),
    meta: { silent: true },
    onSuccess: (session) => queryClient.setQueryData(platformSessionKey, session),
  });
}

/** The answer carries the secret and the backup codes: it is not kept once nothing observes it. */
export function useStartEnrollmentMutation() {
  const client = useApiClient();
  return useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/platform/auth/mfa/enrollment", { params: CSRF })),
    gcTime: 0,
    meta: { silent: true },
  });
}

export function useConfirmEnrollmentMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { totp_code: string }) =>
      unwrap(
        client.POST("/api/v1/platform/auth/mfa/enrollment/confirmation", { params: CSRF, body }),
      ),
    meta: { silent: true },
    onSuccess: (session) => queryClient.setQueryData(platformSessionKey, session),
  });
}

export function usePlatformLogoutMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const result = await client.DELETE("/api/v1/platform/auth/logout", { params: CSRF });
      // 404: the session had already expired, which is what the operator wanted anyway.
      if (!result.response.ok && result.response.status !== 404) {
        throw ApiError.from(result.response, result.error);
      }
    },
    onSuccess: () => queryClient.clear(),
  });
}
