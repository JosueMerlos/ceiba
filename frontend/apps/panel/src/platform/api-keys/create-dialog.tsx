import { useTranslation } from "@ceiba/i18n";
import { Button, Checkbox, Input, Label } from "@ceiba/ui";
import { useId, useState, type FormEvent } from "react";
import { useMe } from "../me/me-provider";
import { Failure } from "../ui/failure";
import { useCreateKey, type Scope } from "./api";
import { CreatedDialog } from "./created-dialog";
import { ACTION, KeyDialog } from "./key-dialog";

/** Mounted only while open: asks what the key is for, then shows it once. */
export function CreateDialog({ onClose }: { onClose(): void }) {
  const { t } = useTranslation(["apiKeys", "common"]);
  const organization = useMe().context.organization!.name;
  const create = useCreateKey();
  const [name, setName] = useState("");
  const [read, setRead] = useState(true);
  const [write, setWrite] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const nameId = useId();
  const helpId = useId();

  if (create.data)
    return (
      <CreatedDialog
        token={create.data.data.token}
        onClose={() => {
          create.reset();
          onClose();
        }}
      />
    );

  const scopes: Scope[] = [
    ...(read ? (["read:appointments"] as const) : []),
    ...(write ? (["write:appointments"] as const) : []),
  ];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (!name.trim() || !scopes.length) return;
    create.mutate({ name: name.trim(), scopes });
  };
  const close = () => {
    // Closing while the key is being issued would lose the only copy of it.
    if (!create.isPending) onClose();
  };

  return (
    <KeyDialog title={t("create")} onClose={close}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={nameId}>{t("form.name")}</Label>
          <Input
            id={nameId}
            value={name}
            maxLength={60}
            autoFocus
            className="h-11"
            aria-describedby={helpId}
            aria-invalid={attempted && !name.trim()}
            onChange={(event) => setName(event.target.value)}
          />
          <p id={helpId} className="text-[0.8125rem] text-muted-foreground">
            {t("form.nameHelp")}
          </p>
          {attempted && !name.trim() ? (
            <p className="text-sm text-destructive">{t("form.nameRequired")}</p>
          ) : null}
        </div>
        <fieldset>
          <legend className="mb-2 font-semibold">{t("form.scopes")}</legend>
          <div className="divide-y rounded-xl border">
            <ScopeOption
              label={t("form.read")}
              help={t("form.readHelp")}
              scope="read:appointments"
              checked={read}
              onChange={(checked) => {
                setRead(checked);
                if (!checked) setWrite(false);
              }}
            />
            <ScopeOption
              label={t("form.write")}
              help={t("form.writeHelp")}
              scope="write:appointments"
              checked={write}
              onChange={(checked) => {
                setWrite(checked);
                if (checked) setRead(true);
              }}
            />
          </div>
          {attempted && !scopes.length ? (
            <p className="mt-1.5 text-sm text-destructive">{t("form.scopeRequired")}</p>
          ) : null}
        </fieldset>
        <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-muted-foreground">
          {t("form.reach", { organization })}
        </p>
        <Failure error={create.error} />
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button type="button" variant="outline" className={ACTION} onClick={close}>
            {t("common:cancel")}
          </Button>
          <Button type="submit" className={ACTION} loading={create.isPending}>
            {t("form.submit")}
          </Button>
        </div>
      </form>
    </KeyDialog>
  );
}

function ScopeOption({
  label,
  help,
  scope,
  checked,
  onChange,
}: {
  label: string;
  help: string;
  scope: Scope;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  const id = useId();
  return (
    <div className="flex gap-3 px-3.5 py-3">
      <Checkbox
        id={id}
        className="mt-px"
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      <label htmlFor={id} className="grid gap-0.5">
        <span className="font-bold">{label}</span>
        <span className="text-[0.8125rem] text-muted-foreground">
          {help} <span className="font-mono">{scope}</span>
        </span>
      </label>
    </div>
  );
}
