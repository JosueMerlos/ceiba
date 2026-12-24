import { useSupportGrantsQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, LoadingState, PageHeader, StatusPage } from "@ceiba/ui";
import { Link, useParams } from "react-router";
import { GrantsTable } from "./grants-table";

export function SupportHistoryPage() {
  const { t } = useTranslation(["backoffice", "errors", "common"]);
  const { id = "" } = useParams();
  const grants = useSupportGrantsQuery(id);

  if (grants.isPending) return <LoadingState label={t("backoffice:organization.loading")} />;
  if (!grants.data) {
    return (
      <StatusPage
        title={t("backoffice:organization.errorTitle")}
        description={t("errors:generic")}
        action={<Button onClick={() => void grants.refetch()}>{t("common:retry")}</Button>}
      />
    );
  }

  return (
    <>
      <Link to={`/organizaciones/${id}`} className="text-sm text-muted-foreground hover:underline">
        {t("backoffice:organization.back")}
      </Link>
      <PageHeader
        title={t("backoffice:organization.fullHistoryTitle")}
        description={t("backoffice:organization.historyIntro")}
      />
      <GrantsTable organizationId={id} grants={grants.data.pages.flatMap((page) => page.data)} />
      {grants.hasNextPage ? (
        <Button
          variant="outline"
          className="mt-4"
          loading={grants.isFetchingNextPage}
          onClick={() => void grants.fetchNextPage()}
        >
          {t("backoffice:organizations.loadMore")}
        </Button>
      ) : null}
    </>
  );
}
