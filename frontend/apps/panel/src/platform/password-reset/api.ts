import { unwrap, useApiClient } from "@ceiba/api-client";
import { useMutation, useQuery } from "@tanstack/react-query";

export function useRequestReset() {
  const client = useApiClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: async (email: string) => {
      const result = await client.POST("/api/v1/auth/password-resets", {
        body: { email },
      });
      if (result.error !== undefined) await unwrap(Promise.resolve(result));
    },
  });
}

export function useResetLink(token: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: ["password-reset-link", token],
    queryFn: () =>
      unwrap(
        client.POST("/api/v1/auth/password-resets/lookup", {
          body: { token },
        }),
      ),
    enabled: token !== "",
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    throwOnError: false,
  });
}

export function useConfirmReset() {
  const client = useApiClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: async (body: { token: string; password: string }) => {
      const result = await client.POST("/api/v1/auth/password-resets/confirmation", {
        body,
      });
      if (result.error !== undefined) await unwrap(Promise.resolve(result));
    },
  });
}
