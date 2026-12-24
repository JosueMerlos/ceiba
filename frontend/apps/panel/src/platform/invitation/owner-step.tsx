import { describeError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, LoadingState } from "@ceiba/ui";
import { useEffect } from "react";
import { TotpActivation } from "../users/totp-activation";
import { useOwnerEnrollment } from "./api";

/** The second factor an owner turns on to take the organization. */
export function OwnerStep({ token, onDone }: { token: string; onDone(): void }) {
  const { t } = useTranslation(["invitation", "common", "errors"]);
  const { start, confirm } = useOwnerEnrollment(token);
  const { mutate } = start;
  useEffect(() => mutate(), [mutate]);

  if (start.isError)
    return (
      <div className="grid gap-3">
        <p role="alert">{describeError(start.error, t)}</p>
        <Button type="button" onClick={() => start.mutate()}>
          {t("common:retry")}
        </Button>
      </div>
    );
  if (!start.data) return <LoadingState label={t("common:loading")} />;

  const enrollment = start.data.data;
  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <h1 className="font-display text-3xl font-semibold">{t("invitation:totp.title")}</h1>
        <p className="text-muted-foreground">
          {t(enrollment.enabled ? "invitation:totp.enabledIntro" : "invitation:totp.intro")}
        </p>
      </header>
      <TotpActivation
        namespace="invitation:totp"
        enrollment={enrollment.enabled ? undefined : enrollment}
        submitLabel={t("invitation:totp.submit")}
        pending={confirm.isPending}
        error={confirm.error}
        onSubmit={(code) => confirm.mutate(code, { onSuccess: onDone })}
      />
    </div>
  );
}
