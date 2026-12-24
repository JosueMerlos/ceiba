import { describeError } from "@ceiba/api-client";
import { translator, useTranslation } from "@ceiba/i18n";
import { BackupCodeList, Button, Input, Label, TotpQr, toast } from "@ceiba/ui";
import { useId, useState, type FormEvent } from "react";

interface Enrollment {
  qr_svg?: string;
  secret_key?: string;
  backup_codes?: string[];
}

interface TotpActivationProps {
  /** Where its words are: both screens that activate a second factor carry the same keys. */
  namespace: "invitation:totp" | "team:twoFactor";
  /** Absent when the factor is already on and only a code is asked. */
  enrollment?: Enrollment;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  /** How the canvas words the code field and what follows it, where it differs. */
  codeLabel?: string;
  note?: string;
  inlineKey?: boolean;
  /** Whoever already has the factor on may only have a backup code at hand. */
  acceptsBackupCode?: boolean;
  onSubmit(code: string): void;
}

export function TotpActivation({
  namespace,
  enrollment,
  submitLabel,
  pending,
  error,
  codeLabel,
  note,
  inlineKey,
  acceptsBackupCode,
  onSubmit,
}: TotpActivationProps) {
  const { t } = useTranslation(["invitation", "team", "errors"]);
  const word = (key: string) => translator(t)(`${namespace}.${key}`);
  const [code, setCode] = useState("");
  const [attempted, setAttempted] = useState(false);
  const id = useId();
  const digits = code.replace(/\s/g, "");
  const backup = !!acceptsBackupCode && /^[a-z0-9]{5}-?[a-z0-9]{5}$/i.test(digits);
  const complete = backup || /^\d{6}$/.test(digits);
  const incomplete = attempted && !complete;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (complete) onSubmit(digits);
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      {enrollment ? (
        <>
          <TotpQr
            inlineKey={inlineKey}
            svg={enrollment.qr_svg ?? ""}
            secretKey={enrollment.secret_key ?? ""}
            labels={{ qr: word("qr"), scan: word("scan"), manual: word("manual") }}
          />
          {enrollment.backup_codes ? (
            <BackupCodeList
              codes={enrollment.backup_codes ?? []}
              labels={{
                title: word("codesTitle"),
                help: word("codesHelp"),
                download: word("download"),
                copy: word("copy"),
                fileName: word("fileName"),
              }}
              onCopied={() => toast.success(word("copied"))}
              onCopyFailed={() => toast.error(word("copyFailed"))}
            />
          ) : null}
        </>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{codeLabel ?? translator(t)(`${namespace}.code`)}</Label>
        <Input
          id={id}
          value={code}
          inputMode={acceptsBackupCode ? "text" : "numeric"}
          autoComplete="one-time-code"
          aria-invalid={incomplete || !!error}
          placeholder={translator(t)(`${namespace}.codePlaceholder`)}
          className="h-12 max-w-50 text-lg font-bold tracking-widest"
          onChange={(event) => setCode(event.target.value)}
        />
        {incomplete ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {translator(t)(`${namespace}.codeIncomplete`)}
          </p>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {describeError(error, t)}
        </p>
      ) : null}
      {note ? (
        <p className="rounded-lg bg-muted px-3.5 py-3 text-sm leading-relaxed">{note}</p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
