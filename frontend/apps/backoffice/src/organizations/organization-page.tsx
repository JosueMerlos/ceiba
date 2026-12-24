import {
  isApiError,
  usePlatformOrganizationQuery,
  useReactivateMutation,
  useSetModuleMutation,
  useSupportGrantsQuery,
  type PlatformOrganization,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, initials, LoadingState, PageHeader, StatusPage, Switch } from "@ceiba/ui";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { longDate } from "./format";
import { GrantsTable } from "./grants-table";
import { OwnerInvitation } from "./owner-invitation";
import { StatusChip } from "./status-chip";
import { SupportDialog } from "./support-dialog";
import { SuspendDialog } from "./suspend-dialog";

export function OrganizationPage() {
  const { t } = useTranslation(["backoffice", "errors", "common"]);
  const { id = "" } = useParams();
  const query = usePlatformOrganizationQuery(id);

  if (query.data) return <Organization organization={query.data.data} />;
  if (query.isPending) return <LoadingState label={t("backoffice:organization.loading")} />;

  const missing = isApiError(query.error) && query.error.status === 404;
  return (
    <StatusPage
      title={t(missing ? "backoffice:organization.notFound" : "backoffice:organization.errorTitle")}
      description={missing ? t("backoffice:notFoundDescription") : t("errors:generic")}
      action={
        missing ? (
          <Button asChild>
            <Link to="/organizaciones">{t("backoffice:organization.back")}</Link>
          </Button>
        ) : (
          <Button onClick={() => void query.refetch()}>{t("common:retry")}</Button>
        )
      }
    />
  );
}

function Organization({ organization }: { organization: PlatformOrganization }) {
  const { t } = useTranslation(["backoffice", "errors", "common"]);
  const [dialog, setDialog] = useState<"suspend" | "support" | null>(null);
  const reactivate = useReactivateMutation(organization.id);
  const grants = useSupportGrantsQuery(organization.id);
  const suspended = organization.status === "suspended";
  const legalName = organization.legal_name?.replace(/\.$/, "");
  const signedUp = t(
    organization.provisioned_by ? "organization.createdBy" : "organization.createdOn",
    { date: longDate(organization.created_at), operator: organization.provisioned_by ?? "" },
  );

  return (
    <div className="grid gap-8">
      <div>
        <Link to="/organizaciones" className="text-sm text-muted-foreground hover:underline">
          {t("organization.back")}
        </Link>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              {organization.name}
              <StatusChip status={organization.status} />
            </span>
          }
          description={[legalName, signedUp].filter(Boolean).join(". ")}
          actions={
            <div className="flex flex-wrap gap-2">
              {suspended ? (
                <Button
                  variant="outline"
                  loading={reactivate.isPending}
                  onClick={() => reactivate.mutate()}
                >
                  {t("organization.reactivate")}
                </Button>
              ) : (
                <Button variant="outline" onClick={() => setDialog("suspend")}>
                  {t("organization.suspend")}
                </Button>
              )}
              <Button disabled={suspended} onClick={() => setDialog("support")}>
                {t("organization.enterSupport")}
              </Button>
            </div>
          }
        />
        {suspended ? (
          <p className="text-sm text-muted-foreground">{t("organization.supportSuspended")}</p>
        ) : null}
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Companies organization={organization} />
        <Owner organization={organization} />
      </div>

      <section className="grid gap-3" aria-labelledby="history-title">
        <div className="grid gap-1">
          <h2 id="history-title" className="font-display text-xl font-semibold">
            {t("organization.history")}
          </h2>
          <p className="max-w-prose text-sm text-muted-foreground">
            {t("organization.historyIntro")}
          </p>
        </div>
        {grants.data ? (
          <GrantsTable organizationId={organization.id} grants={grants.data.pages[0]?.data ?? []} />
        ) : grants.isError ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-destructive" role="alert">
              {t("errors:generic")}
            </p>
            <Button variant="outline" size="sm" onClick={() => void grants.refetch()}>
              {t("common:retry")}
            </Button>
          </div>
        ) : null}
        {grants.hasNextPage ? (
          <Link
            to={`/organizaciones/${organization.id}/soporte`}
            className="text-sm font-semibold underline underline-offset-4"
          >
            {t("organization.fullHistory")}
          </Link>
        ) : null}
      </section>

      <SuspendDialog
        organizationId={organization.id}
        name={organization.name}
        open={dialog === "suspend"}
        onOpenChange={(open) => setDialog(open ? "suspend" : null)}
      />
      <SupportDialog
        organizationId={organization.id}
        name={organization.name}
        open={dialog === "support"}
        onOpenChange={(open) => setDialog(open ? "support" : null)}
      />
    </div>
  );
}

function Companies({ organization }: { organization: PlatformOrganization }) {
  const { t } = useTranslation("backoffice");
  const setModule = useSetModuleMutation(organization.id);

  return (
    <section className="grid content-start gap-3" aria-labelledby="companies-title">
      <h2 id="companies-title" className="font-display text-xl font-semibold">
        {t("organization.companies")}
      </h2>
      <ul className="divide-y rounded-xl border">
        {organization.companies.map((company) => (
          <li key={company.id} className="grid gap-3 p-4">
            <div>
              <h3 className="font-semibold">{company.name}</h3>
              <p className="text-sm text-muted-foreground">
                {t("organization.companyLink", {
                  slug: company.slug,
                  currency: t(`organization.currency.${company.currency as "NIO" | "USD"}`),
                })}
              </p>
            </div>
            {company.modules.map((module) => {
              const pending =
                setModule.isPending &&
                setModule.variables?.companyId === company.id &&
                setModule.variables.moduleKey === module.key;
              // While saving it already shows the chosen value; a failure brings the saved one back.
              const enabled = pending ? setModule.variables!.enabled : module.enabled;
              return (
                <div key={module.key} className="flex items-center justify-between gap-3">
                  <div className="grid text-sm">
                    <span className="font-semibold">{module.name}</span>
                    <span className="text-muted-foreground">
                      {t(enabled ? "organization.moduleOn" : "organization.moduleOff")}
                    </span>
                  </div>
                  <Switch
                    checked={enabled}
                    disabled={pending}
                    aria-label={t("organization.moduleLabel", {
                      module: module.name,
                      company: company.name,
                    })}
                    onCheckedChange={(next) =>
                      setModule.mutate({
                        companyId: company.id,
                        moduleKey: module.key,
                        enabled: next,
                      })
                    }
                  />
                </div>
              );
            })}
            <p className="text-sm text-muted-foreground">
              {t("organization.branches", {
                names: company.branches.map((branch) => branch.name).join(", "),
              })}
            </p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t("organization.companiesNote")}</p>
    </section>
  );
}

function Owner({ organization }: { organization: PlatformOrganization }) {
  const { t } = useTranslation("backoffice");
  const { owner, owner_invitation: invitation } = organization;
  return (
    <section className="grid content-start gap-3" aria-labelledby="owner-title">
      <h2 id="owner-title" className="font-display text-xl font-semibold">
        {t("organization.owner")}
      </h2>
      {owner ? (
        <Person name={owner.full_name} email={owner.email} />
      ) : invitation ? (
        <OwnerInvitation organizationId={organization.id} invitation={invitation} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("organization.noOwnerNoInvitation")}</p>
      )}
    </section>
  );
}

function Person({ name, email }: { name: string; email: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border p-4">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-highlight text-sm font-bold text-highlight-foreground"
      >
        {initials(name)}
      </span>
      <div className="grid min-w-0 text-sm">
        <span className="truncate font-semibold">{name}</span>
        <span className="truncate text-muted-foreground">{email}</span>
      </div>
    </div>
  );
}
