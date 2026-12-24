import { describeError, useVerifyMfaMutation } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, Input, Label } from "@ceiba/ui";
import { useId, useState, type FormEvent } from "react";
import { FormError, StepHeader } from "./auth-frame";
import { restartsSignIn } from "./pending-errors";

interface BackupCodeStepProps {
  onUseApp(): void;
  onRestart(error: unknown): void;
}

export function BackupCodeStep({ onUseApp, onRestart }: BackupCodeStepProps) {
  const { t } = useTranslation(["backoffice", "errors"]);
  const verify = useVerifyMfaMutation();
  const [code, setCode] = useState("");
  const [missing, setMissing] = useState(false);
  const id = useId();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return setMissing(true);
    verify.mutate(
      { backup_code: code.trim() },
      { onError: (error) => restartsSignIn(error) && onRestart(error) },
    );
  };

  const error = missing
    ? t("backoffice:backup.required")
    : verify.error && describeError(verify.error, t);

  return (
    <form onSubmit={submit} noValidate className="grid w-full max-w-95 gap-4.5">
      <StepHeader title={t("backoffice:backup.title")} description={t("backoffice:backup.help")} />
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{t("backoffice:backup.label")}</Label>
        <Input
          id={id}
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setMissing(false);
          }}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={t("backoffice:backup.placeholder")}
          aria-invalid={!!error}
          aria-describedby={`${id}-help`}
          className="tracking-widest"
          autoFocus
        />
        <p id={`${id}-help`} className="text-[0.8125rem] text-muted-foreground">
          {t("backoffice:backup.once")}
        </p>
      </div>
      {error ? <FormError>{error}</FormError> : null}
      <Button type="submit" size="lg" className="h-12" loading={verify.isPending}>
        {t("backoffice:code.submit")}
      </Button>
      <Button
        type="button"
        variant="link"
        className="h-auto min-h-10 justify-start px-0 font-bold"
        onClick={onUseApp}
      >
        {t("backoffice:backup.useApp")}
      </Button>
    </form>
  );
}
