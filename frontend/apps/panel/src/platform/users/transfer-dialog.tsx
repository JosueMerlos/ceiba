import { translator, useTranslation } from "@ceiba/i18n";
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@ceiba/ui";
import { useId, useState, type FormEvent } from "react";
import { useMe } from "../me/me-provider";
import { useActivateTwoFactor, useTeamMutations, type Member } from "./api";
import { DialogActions } from "./dialog-actions";
import { Failure } from "../ui/failure";
import { TeamDialog } from "./dialogs";
import { TotpActivation } from "./totp-activation";

interface TransferDialogProps {
  members: Member[];
  /** Whether the owner already has a second factor; without it the dialog turns it on first. */
  protectedAccount: boolean;
  onActivated(): void;
  onClose(): void;
}

export function TransferDialog({
  members,
  protectedAccount,
  onActivated,
  onClose,
}: TransferDialogProps) {
  const { t } = useTranslation("team");
  const { transfer } = useTeamMutations();
  return protectedAccount ? (
    <TeamDialog
      title={t("transfer")}
      description={t("transferDialog.description")}
      busy={transfer.isPending}
      onClose={onClose}
    >
      <TransferForm members={members} transfer={transfer} onDone={onClose} />
    </TeamDialog>
  ) : (
    <TeamDialog title={t("twoFactor.title")} description={t("twoFactor.intro")} onClose={onClose}>
      <Activation onDone={onActivated} />
    </TeamDialog>
  );
}

function Activation({ onDone }: { onDone(): void }) {
  const { t } = useTranslation("team");
  const { start, confirm } = useActivateTwoFactor();
  const [password, setPassword] = useState("");
  const id = useId();

  if (start.data)
    return (
      <TotpActivation
        namespace="team:twoFactor"
        enrollment={start.data.data}
        submitLabel={t("twoFactor.activate")}
        pending={confirm.isPending}
        error={confirm.error}
        onSubmit={(code) =>
          confirm.mutate(code, {
            onSuccess: () => {
              toast.success(t("twoFactor.activated"));
              onDone();
            },
          })
        }
      />
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password) start.mutate(password);
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{t("twoFactor.password")}</Label>
        <Input
          id={id}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <Failure error={start.error} />
      <Button type="submit" size="lg" loading={start.isPending}>
        {t("twoFactor.start")}
      </Button>
    </form>
  );
}

interface TransferFormProps {
  members: Member[];
  transfer: ReturnType<typeof useTeamMutations>["transfer"];
  onDone(): void;
}

function TransferForm({ members, transfer, onDone }: TransferFormProps) {
  const { t } = useTranslation("team");
  const me = useMe();
  const [recipient, setRecipient] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const ids = { recipient: useId(), name: useId(), code: useId() };
  const others = members.filter((member) => member.user_id !== me.principal.id);
  const chosen = others.find((member) => member.user_id === recipient);
  const organization = me.context.organization!.name;
  const roleNames = (member: Member) =>
    member.memberships.map((access) => translator(t)(`roles.${access.role_key}`)).join(", ");
  const ready = recipient && name.trim() && code.trim();

  if (others.length === 0) return <p>{t("transferDialog.noRecipients")}</p>;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    // Not through the call's callbacks: the reset that follows unmounts this form before they would run.
    void transfer
      .mutateAsync({
        user_id: recipient,
        organization_name: name,
        totp_code: code.replace(/\s/g, ""),
      })
      .then(
        () => {
          toast.success(t("transferDialog.done"));
          onDone();
        },
        () => {},
      );
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor={ids.recipient}>{t("transferDialog.recipient")}</Label>
        <Select value={recipient} onValueChange={setRecipient}>
          <SelectTrigger id={ids.recipient}>
            <SelectValue placeholder={t("transferDialog.recipientRequired")} />
          </SelectTrigger>
          <SelectContent>
            {others.map((member) => (
              <SelectItem key={member.user_id} value={member.user_id}>
                {member.full_name}, {roleNames(member)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {chosen ? (
        <div className="grid gap-2 rounded-xl bg-muted px-3.5 py-3 text-sm leading-relaxed">
          <p>
            <strong>{chosen.full_name}</strong> {t("transferDialog.becomes")}
          </p>
          <p>
            <strong>{t("you")}</strong> {t("transferDialog.youBecome")}
          </p>
          <p className="text-[0.8125rem] text-muted-foreground">
            {t("transferDialog.consequence", { name: chosen.full_name })}
          </p>
        </div>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor={ids.name}>{t("transferDialog.confirmName")}</Label>
        <Input
          id={ids.name}
          value={name}
          placeholder={organization}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={ids.code}>{t("transferDialog.code")}</Label>
        <Input
          id={ids.code}
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          onChange={(event) => setCode(event.target.value)}
        />
        <p className="text-sm text-muted-foreground">{t("transferDialog.codeHelp")}</p>
      </div>
      <Failure error={transfer.error} />
      <DialogActions
        onCancel={onDone}
        variant="destructive"
        disabled={!ready}
        loading={transfer.isPending}
      >
        {t("transfer")}
      </DialogActions>
    </form>
  );
}
