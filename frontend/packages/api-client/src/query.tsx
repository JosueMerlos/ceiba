import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";
import { createApiClient, unwrap, type ApiClient } from "./client";
import type { components } from "./schema";

// Base TanStack Query hooks over the generated client. The `queryFn`s use `unwrap`: they return the contract's typed
// body or reject with ApiError, which is what TanStack Query expects. Server state lives ONLY in the cache.

const ApiClientContext = createContext<ApiClient | null>(null);

export function ApiClientProvider({
  client,
  children,
}: {
  client?: ApiClient;
  children: ReactNode;
}) {
  return (
    <ApiClientContext.Provider value={client ?? defaultClient()}>
      {children}
    </ApiClientContext.Provider>
  );
}

let shared: ApiClient | undefined;
const defaultClient = () => (shared ??= createApiClient());

export function useApiClient(): ApiClient {
  const client = useContext(ApiClientContext);
  if (!client) throw new Error("useApiClient debe usarse dentro de <ApiClientProvider>");
  return client;
}

/** Chosen context (see GET /api/v1/me). Empty = the last used (`ceiba_context` cookie) or the first available. */
export interface MeContext {
  organization_id?: string;
  company_id?: string;
  branch_id?: string;
}

export const queryKeys = {
  session: ["session"] as const,
  me: (context: MeContext = {}) => ["me", context] as const,
  organizations: ["organizations"] as const,
  companies: (organizationId: string) => ["organizations", organizationId, "companies"] as const,
  branches: (organizationId: string, companyId: string) =>
    ["organizations", organizationId, "companies", companyId, "branches"] as const,
  branding: (companyId: string) => ["branding", companyId] as const,
  publicBranding: (slug: string) => ["public-branding", slug] as const,
};

/** Context selector page size: the API maximum (100). Beyond that it is a search box, not a selector. */
// The contract declares X-CSRF-Token as a required parameter; the client middleware replaces it with the real token.
const CSRF_PLACEHOLDER = "";

const SELECTOR_PAGE = { limit: 100 };

export function useSessionQuery({ refetchOnReconnect = true } = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: () => unwrap(client.GET("/api/v1/auth/session")),
    // A session that already answered 401 is not requested again when login mounts (a single GET on startup).
    retryOnMount: false,
    refetchOnReconnect,
  });
}

export function useMeQuery(context: MeContext = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.me(context),
    queryFn: () => unwrap(client.GET("/api/v1/me", { params: { query: context } })),
  });
}

export function useOrganizationsQuery({ enabled = true }: { enabled?: boolean } = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.organizations,
    queryFn: () =>
      unwrap(client.GET("/api/v1/organizations", { params: { query: SELECTOR_PAGE } })),
    enabled,
  });
}

export function useCompaniesQuery(organizationId: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.companies(organizationId ?? ""),
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/organizations/{organization_id}/companies", {
          params: { path: { organization_id: organizationId! }, query: SELECTOR_PAGE },
        }),
      ),
    enabled: !!organizationId,
  });
}

export function useBranchesQuery(
  organizationId: string | undefined,
  companyId: string | undefined,
) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.branches(organizationId ?? "", companyId ?? ""),
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/organizations/{organization_id}/companies/{company_id}/branches", {
          params: {
            path: { organization_id: organizationId!, company_id: companyId! },
            query: SELECTOR_PAGE,
          },
        }),
      ),
    enabled: !!organizationId && !!companyId,
  });
}

/** The password was right and the second factor is still missing: there is no session yet. */
export type PendingSignIn = components["schemas"]["PendingSignIn"];

export function pendingSignIn(body: object): PendingSignIn | undefined {
  const data = (body as { data?: object }).data;
  return data && "step" in data ? (data as PendingSignIn) : undefined;
}

export function useLoginMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (credentials: { email: string; password: string }) =>
      unwrap(client.POST("/api/v1/auth/login", { body: credentials })),
    // The form itself shows the error (invalid credentials, rate limit): no global notice.
    meta: { silent: true },
    // The middleware already stored the CSRF token; the session goes into the cache so the panel does not request it again.
    onSuccess: (answer) => {
      if (!pendingSignIn(answer)) queryClient.setQueryData(queryKeys.session, answer);
    },
  });
}

/** Logs out of this browser and forgets EVERYTHING cached (someone else may use the machine afterwards). */
export function useLogoutMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const result = await client.DELETE("/api/v1/auth/logout", {
        params: { header: { "X-CSRF-Token": CSRF_PLACEHOLDER } },
      });
      // A session that had already ended is just as logged out.
      if (result.error !== undefined && result.response.status !== 401)
        await unwrap(Promise.resolve(result));
    },
    onSuccess: () => queryClient.clear(),
  });
}

export function useLogoutAllMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const result = await client.DELETE("/api/v1/auth/sessions", {
        params: { header: { "X-CSRF-Token": CSRF_PLACEHOLDER } },
      });
      if (result.error !== undefined) await unwrap(Promise.resolve(result));
    },
    onSuccess: () => queryClient.clear(),
  });
}
