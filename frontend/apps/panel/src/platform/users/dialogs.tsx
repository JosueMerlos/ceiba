import { useTranslation } from "@ceiba/i18n";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  cn,
  toast,
} from "@ceiba/ui";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { problemText } from "../forms/problem-text";
import { DialogActions } from "./dialog-actions";
import { useTeamMutations, type Access, type Grantable } from "./api";
import { placeKey } from "./place";
import { useRoleChoice } from "./role-choice";
import { RoleFields } from "./role-cards";

/** Mounted only while open, so every opening starts clean. */
export function TeamDialog({
  title,
  description,
  onClose,
  busy = false,
  wide = false,
  children,
}: {
  title: string;
  description?: string;
  /** While a request is in flight: closing would lose its answer. */
  busy?: boolean;
  wide?: boolean;
  onClose(): void;
  children: ReactNode;
}) {
  const { t } = useTranslation("common");
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t("close")}
        closeClassName={wide ? "grid size-9 place-items-center rounded-[10px] border" : undefined}
        className={cn("max-h-[90svh] overflow-y-auto", wide && "sm:max-w-150")}
      >
        <DialogHeader className={wide ? "border-b pb-3.5" : undefined}>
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
    <TeamDialog title={t("invite")} wide busy={invite.isPending} onClose={onClose}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid items-start gap-3.5 sm:grid-cols-2">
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
        </div>
        <RoleFields choice={choice} />
        <Failure error={invite.error} />
        <DialogActions help={t("form.linkHelp")} onCancel={onClose} loading={invite.isPending}>
          {t("form.send")}
        </DialogActions>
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
    <TeamDialog title={t("changeTitle", { name })} wide busy={change.isPending} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <RoleFields choice={choice} />
        <Failure error={change.error} />
        <DialogActions onCancel={onClose} loading={change.isPending}>
          {t("form.save")}
        </DialogActions>
      </form>
    </TeamDialog>
  );
}
