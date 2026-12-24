import { translator, useTranslation } from "@ceiba/i18n";
import { ActionDialog, ActionSheet, Button, PageHeader, toast } from "@ceiba/ui";
import { ArrowLeftRight, UserPlus } from "lucide-react";
import { useState } from "react";
import { ForbiddenPage } from "../errors/status-pages";
import { useMe } from "../me/me-provider";
import { useCan } from "../permissions/can";
import { QueryBoundary } from "../ui/query-boundary";
import { useCompactScreen } from "../ui/use-compact-screen";
import { useTeamMutations, useTeamQuery, type Team } from "./api";
import { ChangeRoleDialog, Failure, InviteDialog } from "./dialogs";
import type { Open } from "./open";
import { PhoneTeam } from "./phone-team";
import { placeName } from "./place";
import { TeamTables } from "./team-table";
import { TransferDialog } from "./transfer-dialog";

/** /usuarios: who gets into the panel and as what; only what the viewer may do is offered. */
export function UsersPage() {
  const { t } = useTranslation("team");
  const can = useCan();
  const team = useTeamQuery();
  const me = useMe();
  const compact = useCompactScreen();
  const [open, setOpen] = useState<Open | null>(null);
  if (!can("platform.membership.read")) return <ForbiddenPage />;

  const data = team.data?.data;
  return (
    <>
      <PageHeader
        title={t("title")}
        description={
          compact ? undefined : t("description", { organization: me.context.organization!.name })
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {can("platform.organization.transfer") && data ? (
              <Button type="button" variant="outline" onClick={() => setOpen({ kind: "transfer" })}>
                <ArrowLeftRight aria-hidden="true" />
                {t("transfer")}
              </Button>
            ) : null}
            {/* A phone invites from the floating button. */}
            {!compact && data?.grantable.length ? (
              <Button type="button" onClick={() => setOpen({ kind: "invite" })}>
                <UserPlus aria-hidden="true" />
                {t("invite")}
              </Button>
            ) : null}
          </div>
        }
      />
      <QueryBoundary query={team} isEmpty={() => false} empty={null}>
        {(loaded) =>
          compact ? (
            <PhoneTeam team={loaded.data} onAction={setOpen} />
          ) : (
            <TeamTables team={loaded.data} onAction={setOpen} />
          )
        }
      </QueryBoundary>
      {open && data ? <Dialogs open={open} team={data} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Dialogs({ open, team, onClose }: { open: Open; team: Team; onClose(): void }) {
  const { t } = useTranslation(["team", "common", "errors"]);
  const me = useMe();
  const query = useTeamQuery();
  const { remove, revoke } = useTeamMutations();

  switch (open.kind) {
    case "invite":
      return <InviteDialog grantable={team.grantable} onClose={onClose} />;
    case "change":
      return (
        <ChangeRoleDialog
          name={open.member.full_name}
          access={open.access}
          grantable={team.grantable}
          onClose={onClose}
        />
      );
    case "transfer":
      return (
        <TransferDialog
          members={team.members}
          protectedAccount={team.members.some(
            (member) => member.user_id === me.principal.id && member.two_factor_enabled,
          )}
          onActivated={() => void query.refetch()}
          onClose={onClose}
        />
      );
    case "remove":
      return (
        <DangerDialog
          title={t("team:removeTitle", { name: open.member.full_name })}
          description={t("team:removeDescription", {
            role: translator(t)(`team:roles.${open.access.role_key}`),
            place: placeName(open.access, t("team:wholeOrganization")),
          })}
          confirmLabel={t("team:remove")}
          pending={remove.isPending}
          error={remove.error}
          onClose={onClose}
          onConfirm={() =>
            remove.mutate(open.access.id, {
              onSuccess: () => {
                toast.success(t("team:removed"));
                onClose();
              },
            })
          }
        />
      );
    case "revoke":
      return (
        <DangerDialog
          title={t("team:revokeTitle", { email: open.invitation.email })}
          description={t("team:revokeDescription")}
          confirmLabel={t("team:revoke")}
          pending={revoke.isPending}
          error={revoke.error}
          onClose={onClose}
          onConfirm={() =>
            revoke.mutate(open.invitation.id, {
              onSuccess: () => {
                toast.success(t("team:revoked"));
                onClose();
              },
            })
          }
        />
      );
  }
}

interface DangerDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  pending: boolean;
  error: unknown;
  onConfirm(): void;
  onClose(): void;
}

/** Stays open until the server answers, so a refusal is read where it was asked. */
function DangerDialog({
  confirmLabel,
  pending,
  error,
  onConfirm,
  onClose,
  ...rest
}: DangerDialogProps) {
  const { t } = useTranslation("common");
  const Frame = useCompactScreen() ? ActionSheet : ActionDialog;
  return (
    <Frame
      open
      onOpenChange={(open) => !open && onClose()}
      busy={pending}
      title={rest.title}
      cancelLabel={t("cancel")}
      description={
        <div className="grid gap-2">
          <p>{rest.description}</p>
          <Failure error={error} />
        </div>
      }
      actions={
        <Button variant="destructive" loading={pending} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      }
    />
  );
}
