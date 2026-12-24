import { isApiError, unwrap, useApiClient, useSessionQuery } from "@ceiba/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const CSRF = { "X-CSRF-Token": "" };

export function useInvitationQuery(token: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: ["invitation", token],
    queryFn: () =>
      unwrap(client.GET("/api/v1/invitations/{token}", { params: { path: { token } } })),
    retry: false,
    // The answer is what the page explains: never a full-screen error.
    throwOnError: false,
  });
}

/** Signed out is an answer here, not an error to recover from. */
export function useViewer() {
  const session = useSessionQuery({ refetchOnReconnect: false });
  const signedOut = isApiError(session.error) && session.error.status === 401;
  return {
    pending: session.isPending && !signedOut,
    email: signedOut ? undefined : session.data?.data.user.email,
  };
}

export function useAcceptInvitation(token: string) {
  const client = useApiClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (body: { full_name?: string; password?: string; privacy_accepted?: boolean }) =>
      unwrap(
        client.POST("/api/v1/invitations/{token}/accept", {
          params: { path: { token }, header: CSRF },
          body,
        }),
      ),
  });
}

export function useOwnerEnrollment(token: string) {
  const client = useApiClient();
  const params = { path: { token }, header: CSRF };
  return {
    // A query although it posts: each request replaces the secret on the server, so it must happen once however often
    // the screen mounts.
    start: useQuery({
      queryKey: ["invitation-totp", token],
      queryFn: () => unwrap(client.POST("/api/v1/invitations/{token}/accept/totp", { params })),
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
          client.POST("/api/v1/invitations/{token}/accept/totp/confirmation", {
            params,
            body: { totp_code },
          }),
        ),
    }),
  };
}

/** Whatever this browser cached belongs to before joining. */
export function useEnterPanel() {
  const queryClient = useQueryClient();
  // Not the invitation's own queries: asking again for a used link only fails.
  return () =>
    queryClient.resetQueries({
      predicate: (query) => !String(query.queryKey[0]).startsWith("invitation"),
    });
}
