import { useLogoutMutation, useOrganizationsQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, LoadingState, StatusPage } from "@ceiba/ui";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useContextSelection } from "../context/context-provider";
import { ForbiddenPage, UnexpectedPage } from "../errors/status-pages";
import { NoAccessPage } from "./home-page";

/**
 * Nothing to work in. Someone whose organizations are all suspended is told so; with an active one left, a suspended
 * choice just moves to it.
 */
export default function NoContext({ suspended }: { suspended: boolean }) {
  const { t, ready } = useTranslation(["support", "common"], { useSuspense: false });
  const organizations = useOrganizationsQuery();
  const { selection, switchContext } = useContextSelection();
  const list = organizations.data?.data ?? [];
  const active = list.find((organization) => organization.status !== "suspended");
  const names = list.filter((organization) => organization.status === "suspended");
  // Once: an active organization that still answers «suspended» is not asked for again.
  const moveTo = suspended && active?.id !== selection.organization_id ? active?.id : undefined;

  useEffect(() => {
    if (moveTo) switchContext({ organization_id: moveTo });
  }, [moveTo, switchContext]);

  if (organizations.isError) {
    return <UnexpectedPage onRetry={() => void organizations.refetch()} />;
  }
  if (!ready || !organizations.data || moveTo) {
    return <LoadingState label={t("common:loading")} className="min-h-svh" />;
  }
  if (!suspended && (active || names.length === 0)) return <NoAccessPage />;
  if (suspended && (active || names.length === 0)) return <ForbiddenPage withLogout />;

  return <Suspended names={names.map((organization) => organization.name)} />;
}

function Suspended({ names }: { names: string[] }) {
  const { t } = useTranslation(["support", "auth"]);
  const navigate = useNavigate();
  const logout = useLogoutMutation();
  // Ceiba's email or phone, set at build time.
  const contact = import.meta.env.VITE_CEIBA_CONTACT;

  return (
    <StatusPage
      title={t("support:suspended.title")}
      description={[
        t("support:suspended.body", { names: names.join(", ") }),
        contact
          ? t("support:suspended.contact", { contact })
          : t("support:suspended.askAccountPerson"),
      ].join(" ")}
      action={
        <Button
          variant="outline"
          loading={logout.isPending}
          onClick={() =>
            logout.mutate(undefined, {
              onSettled: () => void navigate("/login", { replace: true }),
            })
          }
        >
          {t("auth:logout")}
        </Button>
      }
    />
  );
}
