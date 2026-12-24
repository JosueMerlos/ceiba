import { describeError, useConfirmEnrollmentMutation } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, Checkbox, Input, Label, toast } from "@ceiba/ui";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { FormError, StepHeader } from "./auth-frame";
import { BackupCodeList } from "./backup-code-list";
import { restartsSignIn } from "./pending-errors";

export interface Enrollment {
  qr_svg: string;
  secret_key: string;
  backup_codes: string[];
}

interface EnrollmentStepProps {
  enrollment: Enrollment;
  onRestart(error: unknown): void;
}

export function EnrollmentStep({ enrollment, onRestart }: EnrollmentStepProps) {
  const { t } = useTranslation(["backoffice", "errors"]);
  const confirm = useConfirmEnrollmentMutation();
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const codeId = useId();
  const savedId = useId();
  const digits = code.replace(/\s/g, "");
  const codeMissing = attempted && !/^\d{6}$/.test(digits);
  const savedMissing = attempted && !saved;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (!/^\d{6}$/.test(digits) || !saved) return;
    confirm.mutate(
      { totp_code: digits },
      { onError: (error) => restartsSignIn(error) && onRestart(error) },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid w-full max-w-140 gap-5">
      <StepHeader title={t("backoffice:enroll.title")} description={t("backoffice:enroll.intro")} />
      <ol className="grid gap-4.5">
        <NumberedStep number={1}>
          <div className="flex flex-wrap items-start gap-4.5">
            {/* As an image, never as markup: the SVG comes from the server. */}
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(enrollment.qr_svg)}`}
              alt={t("backoffice:enroll.qrLabel")}
              className="size-33 shrink-0 rounded-lg border p-2"
            />
            <div className="grid min-w-55 flex-1 gap-2">
              <p className="font-semibold">{t("backoffice:enroll.scan")}</p>
              <p className="text-[0.8125rem] text-muted-foreground">
                {t("backoffice:enroll.manual")}
              </p>
              <p className="rounded-lg bg-muted px-2.5 py-2 text-sm font-bold tracking-widest break-words">
                {enrollment.secret_key.replace(/(.{4})(?=.)/g, "$1 ")}
              </p>
            </div>
          </div>
        </NumberedStep>
        <NumberedStep number={2}>
          <div className="grid gap-1.5">
            <Label htmlFor={codeId} className="text-base font-semibold">
              {t("backoffice:enroll.codeLabel")}
            </Label>
            <Input
              id={codeId}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-invalid={codeMissing || confirm.isError}
              className="max-w-50 font-bold tracking-widest"
            />
            {codeMissing ? <FormError>{t("backoffice:code.incomplete")}</FormError> : null}
          </div>
        </NumberedStep>
        <NumberedStep number={3}>
          <BackupCodeList
            codes={enrollment.backup_codes}
            onCopied={() => toast.success(t("backoffice:enroll.copied"))}
            onCopyFailed={() => toast.error(t("backoffice:enroll.copyFailed"))}
          />
        </NumberedStep>
      </ol>
      <div className="grid gap-2">
        <div className="flex items-center gap-2.5">
          <Checkbox
            id={savedId}
            checked={saved}
            onCheckedChange={(checked) => setSaved(checked === true)}
          />
          <Label htmlFor={savedId} className="font-normal">
            {t("backoffice:enroll.saved")}
          </Label>
        </div>
        {savedMissing ? <FormError>{t("backoffice:enroll.needSaved")}</FormError> : null}
      </div>
      {confirm.error ? <FormError>{describeError(confirm.error, t)}</FormError> : null}
      <Button type="submit" size="lg" className="h-12" loading={confirm.isPending}>
        {t("backoffice:enroll.submit")}
      </Button>
    </form>
  );
}

// The number is the list's own; the circle only draws it.
function NumberedStep({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span
        aria-hidden="true"
        className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[0.8125rem] font-bold text-accent-foreground"
      >
        {number}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}
