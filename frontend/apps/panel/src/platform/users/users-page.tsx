import { describeError } from "@ceiba/api-client";
import { translator, useTranslation } from "@ceiba/i18n";
import {
  ActionDialog,
  Badge,
  Button,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from "@ceiba/ui";
import { ArrowLeftRight, UserPlus } from "lucide-react";
import { useState } from "react";
import { ForbiddenPage } from "../errors/status-pages";
import { useMe } from "../me/me-provider";
import { useCan } from "../permissions/can";
import { QueryBoundary } from "../ui/query-boundary";
import {
  useTeamMutations,
  useTeamQuery,
  type Access,
  type Member,
  type PendingInvitation,
  type Team,
} from "./api";
import { ChangeRoleDialog, Failure, InviteDialog } from "./dialogs";
import { placeName } from "./place";
import { TransferDialog } from "./transfer-dialog";

type Open =
  | { kind: "invite" }
  | { kind: "transfer" }
  | { kind: "change"; member: Member; access: Access }
  | { kind: "remove"; member: Member; access: Access }
  | { kind: "revoke"; invitation: PendingInvitation };

/** /usuarios: who gets into the panel and as what; only what the viewer may do is offered. */
export function UsersPage() {
  const { t } = useTranslation("team");
  const can = useCan();
  const team = useTeamQuery();
  const [open, setOpen] = useState<Open | null>(null);
  if (!can("platform.membership.read")) return <ForbiddenPage />;

  const data = team.data?.data;
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <div className="flex flex-wrap gap-2">
            {can("platform.organization.transfer") && data ? (
              <Button type="button" variant="outline" onClick={() => setOpen({ kind: "transfer" })}>
                <ArrowLeftRight aria-hidden="true" />
                {t("transfer")}
              </Button>
            ) : null}
            {data?.grantable.length ? (
              <Button type="button" onClick={() => setOpen({ kind: "invite" })}>
                <UserPlus aria-hidden="true" />
                {t("invite")}
              </Button>
            ) : null}
          </div>
        }
      />
      <QueryBoundary query={team} isEmpty={() => false} empty={null}>
        {(loaded) => <TeamLists team={loaded.data} onAction={setOpen} />}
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
  return (
    <ActionDialog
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

function TeamLists({ team, onAction }: { team: Team; onAction(open: Open): void }) {
  const { t } = useTranslation("team");
  return (
    <div className="grid gap-8">
      <Members members={team.members} onAction={onAction} />
      <section className="grid gap-2">
        <h2 className="font-display text-xl font-semibold">{t("invitations")}</h2>
        {team.invitations.length ? (
          <>
            <Invitations invitations={team.invitations} onAction={onAction} />
            <p className="text-sm text-muted-foreground">{t("invitationsHelp")}</p>
          </>
        ) : (
          <p className="text-muted-foreground">{t("noInvitations")}</p>
        )}
      </section>
    </div>
  );
}

function Members({ members, onAction }: { members: Member[]; onAction(open: Open): void }) {
  const { t } = useTranslation("team");
  const me = useMe();
  return (
    // Folded columns fit a phone: no minimum width to scroll sideways.
    <Table className="min-w-0">
      <TableHeader>
        <TableRow className="border-b">
          <TableHead>{t("columns.person")}</TableHead>
          <TableHead>{t("columns.role")}</TableHead>
          <TableHead className="hidden lg:table-cell">{t("columns.twoFactor")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((member) => (
          <TableRow key={member.user_id}>
            <TableCell className="align-top">
              <span className="font-medium">{member.full_name}</span>
              {member.user_id === me.principal.id ? (
                <Badge variant="muted" className="ml-2">
                  {t("you")}
                </Badge>
              ) : null}
              <span className="block text-sm break-all text-muted-foreground">{member.email}</span>
              <span className="block text-xs text-muted-foreground lg:hidden">
                {t("columns.twoFactor")}:{" "}
                {t(member.two_factor_enabled ? "twoFactorOn" : "twoFactorOff")}
              </span>
            </TableCell>
            <TableCell className="align-top">
              <ul className="grid gap-3">
                {member.memberships.map((access) => (
                  <AccessItem
                    key={access.id}
                    access={access}
                    onChange={() => onAction({ kind: "change", member, access })}
                    onRemove={() => onAction({ kind: "remove", member, access })}
                  />
                ))}
              </ul>
            </TableCell>
            <TableCell className="hidden align-top text-sm text-muted-foreground lg:table-cell">
              {t(member.two_factor_enabled ? "twoFactorOn" : "twoFactorOff")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AccessItem({
  access,
  onChange,
  onRemove,
}: {
  access: Access;
  onChange(): void;
  onRemove(): void;
}) {
  const { t } = useTranslation("team");
  return (
    <li className="grid gap-1">
      <span className="font-medium">{translator(t)(`roles.${access.role_key}`)}</span>
      <span className="text-sm text-muted-foreground">
        {placeName(access, t("wholeOrganization"))}
      </span>
      {access.manageable ? (
        <span className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onChange}>
            {t("changeRole")}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            {t("remove")}
          </Button>
        </span>
      ) : null}
    </li>
  );
}

/** One per row, so that each waits for its own answer and reports it. */
function ResendButton({ id }: { id: string }) {
  const { t } = useTranslation(["team", "errors"]);
  const { resend } = useTeamMutations();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      loading={resend.isPending}
      onClick={() =>
        resend.mutate(id, {
          onSuccess: () => toast.success(t("team:resent")),
          onError: (error) => toast.error(describeError(error, t)),
        })
      }
    >
      {t("team:resend")}
    </Button>
  );
}

function Invitations({
  invitations,
  onAction,
}: {
  invitations: PendingInvitation[];
  onAction(open: Open): void;
}) {
  const { t } = useTranslation(["team", "errors"]);
  return (
    <Table className="min-w-0">
      <TableHeader>
        <TableRow className="border-b">
          <TableHead>{t("team:columns.person")}</TableHead>
          <TableHead>{t("team:columns.role")}</TableHead>
          <TableHead className="hidden sm:table-cell">{t("team:columns.status")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invitations.map((invitation) => (
          <TableRow key={invitation.id}>
            <TableCell className="align-top">
              <span className="font-medium">{invitation.full_name}</span>
              <span className="block text-sm break-all text-muted-foreground">
                {invitation.email}
              </span>
            </TableCell>
            <TableCell className="align-top">
              <span className="block font-medium">
                {translator(t)(`team:roles.${invitation.role_key}`)}
              </span>
              <span className="block text-sm text-muted-foreground">
                {placeName(invitation, t("team:wholeOrganization"))}
              </span>
              {/* The status column is folded away on a phone. */}
              <Badge
                variant={invitation.status === "pending" ? "muted" : "outline"}
                className="mt-1 sm:hidden"
              >
                {t(`team:status.${invitation.status}`)}
              </Badge>
              {invitation.manageable ? (
                <span className="mt-1 flex flex-wrap gap-2">
                  <ResendButton id={invitation.id} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onAction({ kind: "revoke", invitation })}
                  >
                    {t("team:revoke")}
                  </Button>
                </span>
              ) : null}
            </TableCell>
            <TableCell className="hidden align-top sm:table-cell">
              <Badge variant={invitation.status === "pending" ? "muted" : "outline"}>
                {t(`team:status.${invitation.status}`)}
              </Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
