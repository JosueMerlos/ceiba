import { describeError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, LoadingState } from "@ceiba/ui";
import { useState } from "react";
import { TotpActivation } from "../users/totp-activation";
import { useOwnerEnrollment } from "./api";
import { BackupCodesStep } from "./backup-codes-step";

/** The second factor asked of whoever takes a role that needs it. */
export function OwnerStep({
  token,
  admin,
  onDone,
}: {
  token: string;
  admin: boolean;
  onDone(): void;
}) {
  const { t } = useTranslation(["invitation", "common", "errors"]);
  const { start, confirm } = useOwnerEnrollment(token);
  const [confirmed, setConfirmed] = useState(false);

  if (start.isError)
    return (
      <div className="grid gap-3">
        <p role="alert">{describeError(start.error, t)}</p>
        <Button type="button" onClick={() => void start.refetch()}>
          {t("common:retry")}
        </Button>
      </div>
    );
  if (!start.data) return <LoadingState label={t("common:loading")} />;

  const enrollment = start.data.data;
  const codes = enrollment.enabled ? [] : (enrollment.backup_codes ?? []);
  if (confirmed) return <BackupCodesStep codes={codes} onDone={onDone} />;

  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <span className="text-[0.8125rem] font-bold text-primary">{t("invitation:totp.step")}</span>
        <h1 className="font-display text-[1.75rem] leading-tight font-semibold">
          {t("invitation:totp.title")}
        </h1>
        <p className="text-muted-foreground">
          {t(
            enrollment.enabled
              ? "invitation:totp.enabledIntro"
              : admin
                ? "invitation:totp.adminIntro"
                : "invitation:totp.intro",
          )}
        </p>
      </header>
      <TotpActivation
        namespace="invitation:totp"
        enrollment={
          enrollment.enabled
            ? undefined
            : { qr_svg: enrollment.qr_svg, secret_key: enrollment.secret_key }
        }
        inlineKey
        codeLabel={t(enrollment.enabled ? "invitation:totp.anyCode" : "invitation:totp.codeStep")}
        acceptsBackupCode={enrollment.enabled}
        note={codes.length ? t("invitation:totp.codesAfter", { count: codes.length }) : undefined}
        submitLabel={t("invitation:totp.submit")}
        pending={confirm.isPending}
        error={confirm.error}
        onSubmit={(code) =>
          confirm.mutate(code, {
            // Codes are only worth saving once the app has proved it can produce a code.
            onSuccess: () => (codes.length ? setConfirmed(true) : onDone()),
          })
        }
      />
    </div>
  );
}
