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
  const session = useSessionQuery();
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
    start: useMutation({
      meta: { silent: true },
      mutationFn: () => unwrap(client.POST("/api/v1/invitations/{token}/accept/totp", { params })),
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
  return () => queryClient.resetQueries();
}
