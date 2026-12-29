import { translator, useTranslation } from "@ceiba/i18n";
import {
  Badge,
  BottomSheet,
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
} from "@ceiba/ui";
import { ChevronRight, Plus } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { useMe } from "../me/me-provider";
import type { Member, PendingInvitation, Team } from "./api";
import type { Open } from "./open";
import { Avatar, InvitationStatus } from "./person";
import { placeName } from "./place";
import { ResendButton } from "./resend-button";

const SEGMENT =
  "mb-0 h-10 justify-center rounded-[9px] border-0 font-bold data-[state=active]:bg-card data-[state=active]:shadow-sm";

type Selected = { kind: "member" | "invitation"; id: string } | null;

/** The team on a phone: a list to read, and a sheet with what can be done about one of its rows. */
export function PhoneTeam({ team, onAction }: { team: Team; onAction(open: Open): void }) {
  const { t } = useTranslation("team");
  const me = useMe();
  const [selected, setSelected] = useState<Selected>(null);
  // By id: the sheet follows the data as it reloads, and closes with a row that is gone.
  const member =
    selected?.kind === "member" ? team.members.find((m) => m.user_id === selected.id) : undefined;
  const invitation =
    selected?.kind === "invitation"
      ? team.invitations.find((i) => i.id === selected.id)
      : undefined;
  const close = () => setSelected(null);
  const act = (open: Open) => {
    close();
    onAction(open);
  };
  const where = (record: Parameters<typeof placeName>[0] & { role_key: string }) =>
    `${translator(t)(`roles.${record.role_key}`)}, ${placeName(record, t("wholeOrganization"))}`;

  return (
    // Room under the list for the floating button.
    <div className={team.grantable.length ? "pb-24" : undefined}>
      <Tabs defaultValue="members">
        <TabsList
          aria-label={t("tabs.label")}
          className="grid grid-cols-2 gap-1 rounded-xl border-0 bg-muted p-1 shadow-none"
        >
          <TabsTrigger value="members" className={SEGMENT}>
            {t("tabs.members", { total: team.members.length })}
          </TabsTrigger>
          <TabsTrigger value="invitations" className={SEGMENT}>
            {t("tabs.invitations", { total: team.invitations.length })}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="members">
          <ul>
            {team.members.map((person) => (
              <Row
                key={person.user_id}
                name={person.full_name}
                meta={person.memberships.map(where).join(" · ")}
                badge={
                  person.user_id === me.principal.id ? (
                    <Badge>{t("you")}</Badge>
                  ) : person.two_factor_required && !person.two_factor_enabled ? (
                    <Badge variant="warning">{t("twoFactorShort")}</Badge>
                  ) : null
                }
                onOpen={() => setSelected({ kind: "member", id: person.user_id })}
              />
            ))}
          </ul>
        </TabsContent>
        <TabsContent value="invitations">
          {team.invitations.length ? (
            <>
              <ul>
                {team.invitations.map((pending) => (
                  <Row
                    key={pending.id}
                    name={pending.email}
                    meta={where(pending)}
                    badge={<InvitationStatus invitation={pending} />}
                    onOpen={() => setSelected({ kind: "invitation", id: pending.id })}
                  />
                ))}
              </ul>
              <p className="pt-3 text-sm text-muted-foreground">{t("invitationsHelp")}</p>
            </>
          ) : (
            <p className="py-4 text-muted-foreground">{t("noInvitations")}</p>
          )}
        </TabsContent>
      </Tabs>

      {team.grantable.length ? (
        <button
          type="button"
          onClick={() => onAction({ kind: "invite" })}
          className="fixed right-4 bottom-5 z-30 flex h-14 items-center gap-2 rounded-2xl bg-primary pr-5 pl-4 font-bold text-primary-foreground shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="size-5" strokeWidth={2.4} aria-hidden="true" />
          {t("inviteShort")}
        </button>
      ) : null}

      {member ? <MemberSheet member={member} onClose={close} onAction={act} /> : null}
      {invitation ? (
        <InvitationSheet invitation={invitation} onClose={close} onAction={act} />
      ) : null}
    </div>
  );
}

function Row({
  name,
  meta,
  badge,
  onOpen,
}: {
  name: string;
  meta: string;
  badge: ReactNode;
  onOpen(): void;
}) {
  return (
    <li className="border-b">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-[68px] w-full items-center gap-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Avatar name={name} className="size-10 text-[13px]" />
        <span className="grid min-w-0 flex-1">
          <span className="truncate font-semibold">{name}</span>
          <span className="truncate text-[13px] text-muted-foreground">{meta}</span>
        </span>
        {badge}
        <ChevronRight
          className="size-[18px] shrink-0 text-muted-foreground/70"
          aria-hidden="true"
        />
      </button>
    </li>
  );
}

function Sheet({
  title,
  description,
  avatar,
  onClose,
  children,
}: {
  title: string;
  description: string;
  avatar: string;
  onClose(): void;
  children: ReactNode;
}) {
  const { t } = useTranslation("common");
  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={
        <span className="flex items-center gap-3">
          <Avatar name={avatar} className="size-11 text-sm" />
          <span className="min-w-0 break-all">{title}</span>
        </span>
      }
      // Pulled up beside the avatar, under the name.
      description={<span className="-mt-4 block pl-14 text-[13px] break-all">{description}</span>}
      handle
    >
      {children}
      <Button type="button" variant="outline" size="lg" onClick={onClose}>
        {t("close")}
      </Button>
    </BottomSheet>
  );
}

function SheetAction({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "min-h-13 bg-card px-3.5 text-left font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      {...props}
    />
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {rows.map(([term, value]) => (
        <div key={term} className="rounded-[10px] bg-sidebar px-3 py-2.5">
          <dt className="text-xs text-muted-foreground">{term}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function MemberSheet({
  member,
  onClose,
  onAction,
}: {
  member: Member;
  onClose(): void;
  onAction(open: Open): void;
}) {
  const { t } = useTranslation("team");
  return (
    <Sheet
      title={member.full_name}
      description={member.email}
      avatar={member.full_name}
      onClose={onClose}
    >
      {member.memberships.map((access) => (
        <section key={access.id} className="grid gap-2">
          <Facts
            rows={[
              [t("columns.role"), translator(t)(`roles.${access.role_key}`)],
              [t("columns.place"), placeName(access, t("wholeOrganization"))],
            ]}
          />
          {access.manageable ? (
            <div className="grid divide-y overflow-hidden rounded-[14px] border">
              <SheetAction onClick={() => onAction({ kind: "change", member, access })}>
                {t("changeRole")}
              </SheetAction>
              <SheetAction
                className="text-destructive"
                onClick={() => onAction({ kind: "remove", member, access })}
              >
                {t("remove")}
              </SheetAction>
            </div>
          ) : null}
        </section>
      ))}
    </Sheet>
  );
}

function InvitationSheet({
  invitation,
  onClose,
  onAction,
}: {
  invitation: PendingInvitation;
  onClose(): void;
  onAction(open: Open): void;
}) {
  const { t } = useTranslation("team");
  return (
    <Sheet
      title={invitation.email}
      description={invitation.full_name}
      avatar={invitation.email}
      onClose={onClose}
    >
      <Facts
        rows={[
          [t("columns.role"), translator(t)(`roles.${invitation.role_key}`)],
          [t("columns.place"), placeName(invitation, t("wholeOrganization"))],
          [t("columns.status"), <InvitationStatus key="status" invitation={invitation} />],
        ]}
      />
      {invitation.manageable ? (
        <div className="grid grid-cols-2 gap-2">
          <ResendButton id={invitation.id} size="lg" />
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="text-destructive"
            onClick={() => onAction({ kind: "revoke", invitation })}
          >
            {t("revoke")}
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}
