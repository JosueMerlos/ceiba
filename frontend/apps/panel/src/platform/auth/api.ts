import { unwrap, useApiClient } from "@ceiba/api-client";
import { useMutation, useQuery } from "@tanstack/react-query";

const CSRF = { "X-CSRF-Token": "" };

export function useSecondFactor() {
  const client = useApiClient();
  return {
    verify: useMutation({
      meta: { silent: true },
      mutationFn: (body: { totp_code?: string; backup_code?: string }) =>
        unwrap(client.POST("/api/v1/auth/second-factor", { params: { header: CSRF }, body })),
    }),
    abandon: useMutation({
      meta: { silent: true },
      mutationFn: async () => {
        await client.DELETE("/api/v1/auth/second-factor", { params: { header: CSRF } });
      },
    }),
  };
}

/** `key` tells one sign-in attempt from another: each gets its own secret. */
export function useSignInEnrollment(key: string) {
  const client = useApiClient();
  const params = { header: CSRF };
  return {
    // A query although it posts: each request replaces the secret on the server, so it must happen once however often
    // the screen mounts.
    start: useQuery({
      queryKey: ["sign-in-enrollment", key],
      queryFn: () => unwrap(client.POST("/api/v1/auth/second-factor/enrollment", { params })),
      staleTime: Infinity,
      gcTime: 0,
      retry: false,
      refetchOnReconnect: false,
      throwOnError: false,
    }),
    confirm: useMutation({
      meta: { silent: true },
      mutationFn: (totp_code: string) =>
        unwrap(
          client.POST("/api/v1/auth/second-factor/enrollment/confirmation", {
            params,
            body: { totp_code },
          }),
        ),
    }),
  };
}
