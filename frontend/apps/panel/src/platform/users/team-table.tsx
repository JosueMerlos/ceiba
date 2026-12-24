import { translator, useTranslation } from "@ceiba/i18n";
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@ceiba/ui";
import { useMe } from "../me/me-provider";
import type { Member, PendingInvitation, Team } from "./api";
import type { Open } from "./open";
import { Avatar, InvitationStatus, TwoFactorStatus } from "./person";
import { placeName } from "./place";
import { ResendButton } from "./resend-button";

/** The team on a wide screen: members and pending invitations, one tab each. */
export function TeamTables({ team, onAction }: { team: Team; onAction(open: Open): void }) {
  const { t } = useTranslation("team");
  return (
    <Tabs defaultValue="members">
      <TabsList aria-label={t("tabs.label")}>
        <Tab value="members" label={t("tabs.membersLabel")} count={team.members.length} />
        <Tab value="invitations" label={t("invitations")} count={team.invitations.length} />
      </TabsList>
      <TabsContent value="members" className="grid gap-3 pt-3">
        <Members members={team.members} onAction={onAction} />
        <p className="text-[0.8125rem] text-muted-foreground">{t("twoFactorNote")}</p>
      </TabsContent>
      <TabsContent value="invitations" className="grid gap-3 pt-3">
        {team.invitations.length ? (
          <>
            <Invitations invitations={team.invitations} onAction={onAction} />
            <p className="text-[0.8125rem] text-muted-foreground">{t("invitationsHelp")}</p>
          </>
        ) : (
          <p className="text-muted-foreground">{t("noInvitations")}</p>
        )}
      </TabsContent>
    </Tabs>
  );
}

function Tab({ value, label, count }: { value: string; label: string; count: number }) {
  return (
    <TabsTrigger value={value} className="group h-11 font-bold">
      {label}
      <span className="rounded-full bg-muted px-1.5 text-xs group-data-[state=active]:bg-accent group-data-[state=active]:text-accent-foreground">
        {count}
      </span>
    </TabsTrigger>
  );
}

function Columns({ names }: { names: string[] }) {
  return (
    <TableHeader>
      <TableRow className="border-b">
        {names.map((name, index) => (
          <TableHead key={name} className={index === names.length - 1 ? "text-right" : undefined}>
            {name}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

function Members({ members, onAction }: { members: Member[]; onAction(open: Open): void }) {
  const { t } = useTranslation("team");
  const me = useMe();
  const columns = ["person", "role", "place", "twoFactor", "actions"] as const;
  return (
    <Table>
      <Columns names={columns.map((column) => t(`columns.${column}`))} />
      <TableBody>
        {members.map((member) =>
          // One line per access, with the person and their second step spanning theirs.
          member.memberships.map((access, index) => (
            <TableRow key={access.id}>
              {index === 0 ? (
                <TableCell rowSpan={member.memberships.length}>
                  <span className="flex items-center gap-2.5">
                    <Avatar name={member.full_name} />
                    <span className="grid min-w-0">
                      <span className="font-semibold">{member.full_name}</span>
                      <span className="text-[0.8125rem] break-all text-muted-foreground">
                        {member.email}
                      </span>
                    </span>
                  </span>
                </TableCell>
              ) : null}
              <TableCell className="font-semibold">
                {translator(t)(`roles.${access.role_key}`)}
              </TableCell>
              <TableCell>{placeName(access, t("wholeOrganization"))}</TableCell>
              {index === 0 ? (
                <TableCell rowSpan={member.memberships.length}>
                  <TwoFactorStatus member={member} />
                </TableCell>
              ) : null}
              <TableCell className="text-right whitespace-nowrap">
                {access.manageable ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onAction({ kind: "change", member, access })}
                    >
                      {t("changeRole")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => onAction({ kind: "remove", member, access })}
                    >
                      {t("remove")}
                    </Button>
                  </>
                ) : member.user_id === me.principal.id ? (
                  <span className="text-[0.8125rem] text-muted-foreground">{t("you")}</span>
                ) : null}
              </TableCell>
            </TableRow>
          )),
        )}
      </TableBody>
    </Table>
  );
}

function Invitations({
  invitations,
  onAction,
}: {
  invitations: PendingInvitation[];
  onAction(open: Open): void;
}) {
  const { t } = useTranslation("team");
  const columns = ["email", "role", "place", "status", "actions"] as const;
  return (
    <Table>
      <Columns names={columns.map((column) => t(`columns.${column}`))} />
      <TableBody>
        {invitations.map((invitation) => (
          <TableRow key={invitation.id}>
            <TableCell className="font-semibold break-all">{invitation.email}</TableCell>
            <TableCell>{translator(t)(`roles.${invitation.role_key}`)}</TableCell>
            <TableCell>{placeName(invitation, t("wholeOrganization"))}</TableCell>
            <TableCell>
              <InvitationStatus invitation={invitation} />
            </TableCell>
            <TableCell className="text-right whitespace-nowrap">
              {invitation.manageable ? (
                <span className="inline-flex gap-1">
                  <ResendButton id={invitation.id} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => onAction({ kind: "revoke", invitation })}
                  >
                    {t("revoke")}
                  </Button>
                </span>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
