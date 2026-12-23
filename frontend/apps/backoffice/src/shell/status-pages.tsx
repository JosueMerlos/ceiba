import { useTranslation } from "@ceiba/i18n";
import { Button, StatusPage } from "@ceiba/ui";
import { Link } from "react-router";

export function NotFoundPage() {
  const { t } = useTranslation(["backoffice", "errors", "common"]);
  return (
    <StatusPage
      code="404"
      title={t("errors:notFound.title")}
      description={t("backoffice:notFoundDescription")}
      action={
        <Button asChild>
          <Link to="/">{t("common:backToStart")}</Link>
        </Button>
      }
    />
  );
}
