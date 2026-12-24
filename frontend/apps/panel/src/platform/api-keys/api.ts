import { unwrap, useApiClient, type components } from "@ceiba/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMe } from "../me/me-provider";

export type ApiKey = components["schemas"]["ApiKey"];
export type IssuedKey = components["schemas"]["ApiKeyCreated"];
export type Scope = ApiKey["scopes"][number];

const KEYS = "/api/v1/organizations/{organization_id}/api_keys";
const CSRF = { "X-CSRF-Token": "" };

function useOrganizationKeys() {
  const client = useApiClient();
  const organization = useMe().context.organization!.id;
  return {
    client,
    queryKey: ["apiKeys", organization] as const,
    path: { organization_id: organization },
  };
}

export function useApiKeys() {
  const { client, queryKey, path } = useOrganizationKeys();
  return useQuery({
    queryKey,
    queryFn: () => unwrap(client.GET(KEYS, { params: { path } })),
  });
}

// The answer to issuing a key holds its token: it lives only as long as the dialog that shows it.
const ISSUING = { gcTime: 0, meta: { silent: true } };

export function useCreateKey() {
  const { client, queryKey, path } = useOrganizationKeys();
  const queryClient = useQueryClient();
  return useMutation({
    ...ISSUING,
    mutationFn: (body: { name: string; scopes: Scope[] }) =>
      unwrap(client.POST(KEYS, { params: { path, header: CSRF }, body })),
    onSettled: () => void queryClient.invalidateQueries({ queryKey }),
  });
}

export function useRotateKey() {
  const { client, queryKey, path } = useOrganizationKeys();
  const queryClient = useQueryClient();
  return useMutation({
    ...ISSUING,
    mutationFn: (id: string) =>
      unwrap(
        client.POST(`${KEYS}/{id}/rotation`, { params: { path: { ...path, id }, header: CSRF } }),
      ),
    onSettled: () => void queryClient.invalidateQueries({ queryKey }),
  });
}

export function useRevokeKey() {
  const { client, queryKey, path } = useOrganizationKeys();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (id: string) =>
      unwrap(client.DELETE(`${KEYS}/{id}`, { params: { path: { ...path, id }, header: CSRF } })),
    // A success waits for the new list; a refusal is told at once.
    onSettled: (_data, error) => {
      const reload = queryClient.invalidateQueries({ queryKey });
      return error ? undefined : reload;
    },
  });
}
