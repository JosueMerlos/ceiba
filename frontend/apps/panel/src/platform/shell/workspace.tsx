import { useMeQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { LoadingState } from "@ceiba/ui";
import { lazy, Suspense, useMemo } from "react";
import { useRoutes } from "react-router";
import { routesFor } from "../../modules/registry";
import { BrandingProvider } from "../branding/branding-provider";
import { ContextProvider, useContextSelection } from "../context/context-provider";
import { NotFoundPage, UnexpectedPage } from "../errors/status-pages";
import { isSuspended } from "../errors/suspended";
import { MeProvider, useMe } from "../me/me-provider";
import { AppShell } from "./app-shell";

// Seldom seen: it does not weigh on startup.
const NoContext = lazy(() => import("./no-context"));

/** Private route: loads /me for the chosen context and mounts the layout with what /me allows. */
export function Workspace() {
  return (
    <ContextProvider>
      <MeGate />
    </ContextProvider>
  );
}

function MeGate() {
  const { t } = useTranslation("common");
  const { selection } = useContextSelection();
  const me = useMeQuery(selection);

  const loading = <LoadingState label={t("loading")} className="min-h-svh" />;
  if (me.isPending) return loading;
  const suspended = isSuspended(me.error);
  if (me.isError && !suspended) return <UnexpectedPage onRetry={() => void me.refetch()} />;
  // Without an organization to work in: either none at all, or the chosen one is suspended.
  if (suspended || !me.data?.data.context.organization) {
    return (
      <Suspense fallback={loading}>
        <NoContext suspended={suspended} />
      </Suspense>
    );
  }

  return (
    <MeProvider me={me.data.data}>
      <BrandingProvider>
        <AppShell />
      </BrandingProvider>
    </MeProvider>
  );
}

/**
 * Routes of active modules (front-end registry). What /me does not offer does not exist: a URL of an inactive module or
 * without permission lands on "not found", as the backend would answer (404, not 403).
 */
export function ModuleRoutes() {
  const me = useMe();
  const routes = useMemo(
    () => [
      ...routesFor(me).map(({ path, element }) => ({ path, element })),
      { path: "*", element: <NotFoundPage /> },
    ],
    [me],
  );
  return useRoutes(routes);
}
