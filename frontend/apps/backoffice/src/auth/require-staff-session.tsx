import { isApiError, usePlatformSessionQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, LoadingState, StatusPage } from "@ceiba/ui";
import { Navigate, Outlet } from "react-router";

/** Screens for a signed-in operator. The API answers 404 when there is no full session. */
export function RequireStaffSession() {
  const { t } = useTranslation(["backoffice", "errors", "common"]);
  const session = usePlatformSessionQuery();

  if (session.data) return <Outlet />;
  if (session.isPending) return <LoadingState label={t("backoffice:session.loading")} />;
  if (isApiError(session.error) && session.error.status === 404) {
    return <Navigate to="/login" replace />;
  }
  return (
    <StatusPage
      title={t("backoffice:session.errorTitle")}
      description={t("errors:generic")}
      action={<Button onClick={() => void session.refetch()}>{t("common:retry")}</Button>}
    />
  );
}
