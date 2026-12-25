import { describeError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, StatusPage } from "@ceiba/ui";

export function MetricsError({ error, onRetry }: { error: unknown; onRetry(): void }) {
  const { t } = useTranslation(["metrics", "errors", "common"]);
  return (
    <StatusPage
      title={t("metrics:errorTitle")}
      description={describeError(error, t)}
      action={<Button onClick={onRetry}>{t("common:retry")}</Button>}
    />
  );
}
