import {
  createApiClient,
  createCsrfStore,
  createQueryClient,
  describeError,
  isApiError,
  unwrap,
  type components,
} from "@ceiba/api-client";
import { createI18n, type CreateI18nOptions } from "@ceiba/i18n";
import { toast } from "@ceiba/ui";
import { createBrowserRouter, createMemoryRouter, type RouteObject } from "react-router";
import { pages } from "../app/router";
import { RouteError } from "../platform/errors/status-pages";
import { Workspace } from "../platform/shell/workspace";

export type SupportSession = components["schemas"]["SupportSession"];

const HEADER = "X-Ceiba-Support-Grant";
// Either one means this grant no longer opens anything.
const OVER = new Set(["platform.support_grant_expired", "access.organization_suspended"]);
const isOver = (error: unknown) => isApiError(error) && OVER.has(error.code);

interface Options {
  apiBaseUrl?: string;
  /** Where the tab was opened: `/soporte` with a code, `/soporte/<grant>/…` on a reload. */
  path: string;
  token?: string;
  history?: "browser" | "memory";
  retry?: false;
  onMissingKey?: CreateI18nOptions["onMissingKey"];
  /** Tests: instead of leaving the panel. */
  leave?(url: string): void;
}

const routes: RouteObject[] = [
  {
    path: "/",
    element: <Workspace />,
    errorElement: <RouteError />,
    children: [{ errorElement: <RouteError />, children: pages }],
  },
];

/**
 * Its own query cache, CSRF token and API client: a support tab never shares state with a panel session of the same
 * browser. Redeems the code here, outside React, because it works only once.
 */
export async function createSupportApp({
  apiBaseUrl = "",
  path,
  token,
  history = "browser",
  retry,
  onMissingKey,
  leave = (url) => window.location.assign(url),
}: Options) {
  const i18n = await createI18n({ onMissingKey });
  await i18n.loadNamespaces("support");
  const csrf = createCsrfStore();
  const opening = createApiClient({ baseUrl: apiBaseUrl, csrf });
  const [, , grantInPath, ...rest] = path.split("/");

  let session: SupportSession;
  try {
    if (token) {
      const answer = await unwrap(
        opening.POST("/api/v1/support/session", { body: { handoff_token: token } }),
      );
      session = answer.data;
    } else if (grantInPath) {
      const answer = await unwrap(
        opening.GET("/api/v1/support/session", { params: { header: { [HEADER]: grantInPath } } }),
      );
      session = answer.data;
    } else {
      return { status: "invalid" as const, i18n };
    }
  } catch (error) {
    if (isOver(error)) return { status: "over" as const, i18n };
    const gone = isApiError(error) && error.status < 500;
    return { status: gone ? ("invalid" as const) : ("failed" as const), i18n };
  }

  const grantId = session.grant_id;
  const apiClient = createApiClient({
    baseUrl: apiBaseUrl,
    csrf,
    headers: { [HEADER]: grantId },
  });

  let over = false;
  const listeners = new Set<() => void>();
  const ending = {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    isOver: () => over,
    end: () => {
      over = true;
      listeners.forEach((listener) => listener());
    },
  };

  const basename = `/soporte/${grantId}`;
  const inside = token ? "" : rest.join("/");
  const url = inside ? `${basename}/${inside}` : basename;
  let router;
  if (history === "memory") {
    router = createMemoryRouter(routes, { basename, initialEntries: [url] });
  } else {
    window.history.replaceState(null, "", token ? url : window.location.href);
    router = createBrowserRouter(routes, { basename });
  }

  const queryClient = createQueryClient({
    retry,
    onUnauthorized: ending.end,
    onError: (error) => {
      if (isOver(error)) ending.end();
    },
    toErrorBoundary: (error) =>
      !isOver(error) && isApiError(error) && (error.status === 403 || error.status === 404),
    notify: (error) => {
      if (!isOver(error)) toast.error(describeError(error, i18n.t));
    },
  });

  // Every screen asks again: the server is the one that knows whether the access is still open, and audits what is seen.
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, staleTime: 0 } });

  return {
    status: "active" as const,
    i18n,
    apiClient,
    queryClient,
    router,
    session,
    ending,
    leave,
  };
}

export type SupportAppState = Awaited<ReturnType<typeof createSupportApp>>;
export type ActiveSupportApp = Extract<SupportAppState, { status: "active" }>;
