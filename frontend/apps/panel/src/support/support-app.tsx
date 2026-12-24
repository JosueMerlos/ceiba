import { ApiClientProvider } from "@ceiba/api-client";
import { I18nextProvider, useTranslation } from "@ceiba/i18n";
import { Button, StatusPage, Toaster } from "@ceiba/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { RouterProvider } from "react-router";
import { SupportModeContext } from "../platform/support-mode";
import type { ActiveSupportApp, SupportAppState } from "./create-support-app";
import { SupportExpired } from "./support-expired";
import { SupportStrip } from "./support-strip";

export function SupportApp({ app }: { app: SupportAppState }) {
  return (
    <I18nextProvider i18n={app.i18n}>
      {app.status === "active" ? <Active app={app} /> : <Closed status={app.status} />}
    </I18nextProvider>
  );
}

function Closed({ status }: { status: "invalid" | "failed" | "over" }) {
  const { t } = useTranslation(["support", "errors", "common"]);
  if (status === "failed") {
    return (
      <StatusPage
        title={t("errors:unexpected.title")}
        description={t("errors:unexpected.description")}
        action={<Button onClick={() => window.location.reload()}>{t("common:retry")}</Button>}
      />
    );
  }
  return (
    <StatusPage
      title={t(status === "over" ? "support:expiredTitle" : "support:invalidTitle")}
      description={t(status === "over" ? "support:endedUnknown" : "support:invalidDescription")}
    />
  );
}

function Active({ app }: { app: ActiveSupportApp }) {
  const { session, ending, queryClient } = app;
  const over = useSyncExternalStore(ending.subscribe, ending.isOver);
  const mode = useMemo(() => ({ grantId: session.grant_id }), [session.grant_id]);

  // Once it is over nothing of the business stays on screen or in memory.
  useEffect(() => {
    if (over) queryClient.clear();
  }, [over, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={app.apiClient}>
        {over ? (
          <SupportExpired session={session} leave={app.leave} />
        ) : (
          <SupportModeContext.Provider value={mode}>
            <SupportStrip session={session} onExpire={ending.end} leave={app.leave} />
            <RouterProvider router={app.router} />
          </SupportModeContext.Provider>
        )}
        <Toaster />
      </ApiClientProvider>
    </QueryClientProvider>
  );
}
