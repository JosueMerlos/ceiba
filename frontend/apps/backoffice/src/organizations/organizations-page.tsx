import { usePlatformOrganizationsQuery, type OrganizationStatus } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  Input,
  LoadingState,
  PageHeader,
  StatusPage,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToggleGroup,
  ToggleGroupItem,
} from "@ceiba/ui";
import { Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { shortDate } from "./format";
import { InvitationBadge } from "./invitation-badge";
import { StatusChip } from "./status-chip";

const FILTERS: Record<string, OrganizationStatus> = {
  activas: "active",
  suspendidas: "suspended",
};
const SEARCH_DELAY = 250;
const COLUMNS = ["organization", "companies", "branches", "owner", "status", "created"] as const;

export function OrganizationsPage() {
  const { t } = useTranslation(["backoffice", "common", "errors"]);
  // Search and filter live in the URL: going back from an organization keeps them.
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const estado = params.get("estado") ?? "";
  const [text, setText] = useState(q);
  const [seen, setSeen] = useState(q);
  // The search the box itself last wrote to the URL. Kept here and not in the history, which would replay it on "Back".
  const [written, setWritten] = useState<string | null>(null);
  // The URL can change from outside, as with the sidebar link: the box follows it.
  if (seen !== q) {
    setSeen(q);
    // Its own write can land after more typing: only a change from elsewhere replaces the text.
    if (q !== written) setText(q);
    setWritten(null);
  }
  const list = usePlatformOrganizationsQuery({
    q,
    status: FILTERS[estado],
    unacceptedOwner: estado === "sin-aceptar",
  });

  const update = (name: string, value: string) => {
    if (name === "q") setWritten(value);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(() => update("q", text.trim()), SEARCH_DELAY);
    return () => clearTimeout(timer);
  });

  const rows = list.data?.pages.flatMap((page) => page.data) ?? [];

  return (
    <>
      <PageHeader
        title={t("backoffice:organizations.title")}
        description={t("backoffice:organizations.intro")}
        actions={
          <Button asChild>
            <Link to="/organizaciones/nueva">
              <Plus aria-hidden="true" />
              {t("backoffice:organizations.signUp")}
            </Link>
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="pl-9"
            aria-label={t("backoffice:organizations.searchLabel")}
            placeholder={t("backoffice:organizations.searchPlaceholder")}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <ToggleGroup
          aria-label={t("backoffice:organizations.filter")}
          value={estado}
          onValueChange={(value) => update("estado", value)}
        >
          <ToggleGroupItem value="">{t("backoffice:organizations.all")}</ToggleGroupItem>
          <ToggleGroupItem value="activas">
            {t("backoffice:organizations.activeFilter")}
          </ToggleGroupItem>
          <ToggleGroupItem value="suspendidas">
            {t("backoffice:organizations.suspendedFilter")}
          </ToggleGroupItem>
          <ToggleGroupItem value="sin-aceptar">
            {t("backoffice:organizations.unacceptedFilter")}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {list.isPending ? (
        <LoadingState label={t("backoffice:organizations.loading")} />
      ) : list.isError && !list.data ? (
        <StatusPage
          title={t("backoffice:organizations.errorTitle")}
          description={t("errors:generic")}
          action={<Button onClick={() => void list.refetch()}>{t("common:retry")}</Button>}
        />
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-input px-6 py-8 text-center text-muted-foreground">
          {t("backoffice:organizations.empty")}
        </p>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((column) => (
                  <TableHead key={column}>
                    {t(`backoffice:organizations.columns.${column}`)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((organization) => (
                <TableRow key={organization.id}>
                  <TableCell>
                    <Link
                      to={`/organizaciones/${organization.id}`}
                      className="font-semibold underline-offset-4 hover:underline"
                    >
                      {organization.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {organization.slugs.map((slug) => `/c/${slug}`).join(", ")}
                    </span>
                  </TableCell>
                  <TableCell>{organization.companies_count}</TableCell>
                  <TableCell>{organization.branches_count}</TableCell>
                  <TableCell>
                    <div className="grid justify-items-start gap-1">
                      <span>
                        {organization.owner?.full_name ??
                          organization.owner_invitation?.full_name ??
                          t("backoffice:organizations.noOwner")}
                      </span>
                      {organization.owner || organization.owner_invitation ? (
                        <InvitationBadge invitation={organization.owner_invitation} />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusChip status={organization.status} />
                  </TableCell>
                  <TableCell>{shortDate(organization.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {list.hasNextPage ? (
            <Button
              variant="outline"
              className="mt-4"
              loading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              {t("backoffice:organizations.loadMore")}
            </Button>
          ) : null}
        </>
      )}
    </>
  );
}
