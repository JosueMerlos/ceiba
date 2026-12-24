import { describeError, useVerifyMfaMutation } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, CodeInput, type CodeInputHandle } from "@ceiba/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FormError, StepHeader } from "./auth-frame";
import { restartsSignIn } from "./pending-errors";

const LENGTH = 6;

interface CodeStepProps {
  onUseBackup(): void;
  onRestart(error: unknown): void;
}

export function CodeStep({ onUseBackup, onRestart }: CodeStepProps) {
  const { t } = useTranslation(["backoffice", "errors"]);
  const verify = useVerifyMfaMutation();
  const [code, setCode] = useState("");
  const [incomplete, setIncomplete] = useState(false);
  const input = useRef<CodeInputHandle>(null);

  // On entering and after each rejected code. It waits for the render: the boxes are disabled while the request runs,
  // and a fast answer may never paint that state, hence the attempt's timestamp.
  useEffect(() => {
    if (!verify.isPending) input.current?.focus();
  }, [verify.isPending, verify.submittedAt, verify.isError]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (code.length < LENGTH) return setIncomplete(true);
    verify.mutate(
      { totp_code: code },
      {
        onError: (error) => {
          if (restartsSignIn(error)) return onRestart(error);
          setCode("");
        },
      },
    );
  };

  const error = incomplete
    ? t("backoffice:code.incomplete")
    : verify.error && describeError(verify.error, t);

  return (
    <form onSubmit={submit} noValidate className="grid w-full max-w-95 gap-4.5">
      <StepHeader title={t("backoffice:code.title")} description={t("backoffice:code.help")} />
      <CodeInput
        ref={input}
        length={LENGTH}
        value={code}
        onChange={(value) => {
          setCode(value);
          setIncomplete(false);
        }}
        label={t("backoffice:code.group")}
        digitLabel={(position) => t("backoffice:code.digit", { position })}
        invalid={!!error}
        disabled={verify.isPending}
      />
      {error ? <FormError>{error}</FormError> : null}
      <Button type="submit" size="lg" className="h-12" loading={verify.isPending}>
        {t("backoffice:code.submit")}
      </Button>
      <Button
        type="button"
        variant="link"
        className="h-auto min-h-10 justify-start px-0 text-left font-bold whitespace-normal"
        onClick={onUseBackup}
      >
        {t("backoffice:code.useBackup")}
      </Button>
    </form>
  );
}
