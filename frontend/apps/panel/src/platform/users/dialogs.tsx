import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  toast,
} from "@ceiba/ui";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { problemText } from "../forms/problem-text";
import { useTeamMutations, type Access, type Grantable } from "./api";
import { placeKey } from "./place";
import { RoleFields, useRoleChoice } from "./role-fields";

/** Mounted only while open, so every opening starts clean. */
export function TeamDialog({
  title,
  description,
  onClose,
  busy = false,
  children,
}: {
  title: string;
  description?: string;
  /** While a request is in flight: closing would lose its answer. */
  busy?: boolean;
  onClose(): void;
  children: ReactNode;
}) {
  const { t } = useTranslation("common");
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent closeLabel={t("close")} className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Failure({ error }: { error: unknown }) {
  const { t } = useTranslation("errors");
  if (!error) return null;
  return (
    <p role="alert" className="text-sm font-medium text-destructive">
      {problemText(error, t)}
    </p>
  );
}

export function InviteDialog({ grantable, onClose }: { grantable: Grantable[]; onClose(): void }) {
  const { t } = useTranslation("team");
  const { invite } = useTeamMutations();
  const choice = useRoleChoice(grantable);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [attempted, setAttempted] = useState(false);
  const ids = { name: useId(), email: useId() };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (!name.trim() || !email.trim() || !choice.destination) return;
    invite.mutate(
      { full_name: name.trim(), email: email.trim(), ...choice.destination },
      {
        onSuccess: () => {
          toast.success(t("sent", { email: email.trim() }));
          onClose();
        },
      },
    );
  };

  return (
    <TeamDialog title={t("invite")} busy={invite.isPending} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={ids.name}>{t("form.name")}</Label>
          <Input
            id={ids.name}
            value={name}
            autoFocus
            aria-invalid={attempted && !name.trim()}
            onChange={(event) => setName(event.target.value)}
          />
          {attempted && !name.trim() ? (
            <p className="text-sm text-destructive">{t("form.nameRequired")}</p>
          ) : null}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={ids.email}>{t("form.email")}</Label>
          <Input
            id={ids.email}
            type="email"
            value={email}
            aria-invalid={attempted && !email.trim()}
            onChange={(event) => setEmail(event.target.value)}
          />
          {attempted && !email.trim() ? (
            <p className="text-sm text-destructive">{t("form.emailRequired")}</p>
          ) : null}
        </div>
        <RoleFields choice={choice} />
        <p className="text-sm text-muted-foreground">{t("form.linkHelp")}</p>
        <Failure error={invite.error} />
        <Button type="submit" size="lg" loading={invite.isPending}>
          {t("form.send")}
        </Button>
      </form>
    </TeamDialog>
  );
}

export function ChangeRoleDialog({
  name,
  access,
  grantable,
  onClose,
}: {
  name: string;
  access: Access;
  grantable: Grantable[];
  onClose(): void;
}) {
  const { t } = useTranslation("team");
  const { change } = useTeamMutations();
  const choice = useRoleChoice(grantable, { role: access.role_key, place: placeKey(access) });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!choice.destination) return;
    change.mutate(
      { id: access.id, ...choice.destination },
      {
        onSuccess: () => {
          toast.success(t("changed"));
          onClose();
        },
      },
    );
  };

  return (
    <TeamDialog title={t("changeTitle", { name })} busy={change.isPending} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <RoleFields choice={choice} />
        <Failure error={change.error} />
        <Button type="submit" size="lg" loading={change.isPending}>
          {t("form.save")}
        </Button>
      </form>
    </TeamDialog>
  );
}
