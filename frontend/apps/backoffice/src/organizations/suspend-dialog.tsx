import { describeError, useSuspendMutation } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { ActionDialog, Button, Label, Textarea } from "@ceiba/ui";
import { useState } from "react";

export function SuspendDialog({
  organizationId,
  name,
  open,
  onOpenChange,
}: {
  organizationId: string;
  name: string;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const { t } = useTranslation(["backoffice", "errors"]);
  const suspend = useSuspendMutation(organizationId);
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);

  const change = (next: boolean) => {
    if (!next) {
      setReason("");
      setMissing(false);
      suspend.reset();
    }
    onOpenChange(next);
  };

  const submit = () => {
    if (!reason.trim()) return setMissing(true);
    suspend.mutate(reason.trim(), { onSuccess: () => change(false) });
  };

  return (
    <ActionDialog
      open={open}
      onOpenChange={change}
      busy={suspend.isPending}
      title={t("backoffice:suspend.title", { name })}
      cancelLabel={t("backoffice:suspend.cancel")}
      description={
        <div className="grid gap-2">
          <ul className="grid list-disc gap-2 pl-5 marker:text-muted-foreground">
            <li>{t("backoffice:suspend.noLogin")}</li>
            <li>{t("backoffice:suspend.noBookings")}</li>
            <li>{t("backoffice:suspend.nothingDeleted")}</li>
          </ul>
          <div className="mt-1 grid gap-1.5">
            <Label htmlFor="suspend-reason">{t("backoffice:suspend.reason")}</Label>
            <Textarea
              id="suspend-reason"
              maxLength={500}
              placeholder={t("backoffice:suspend.reasonPlaceholder")}
              value={reason}
              aria-invalid={missing}
              aria-describedby="suspend-reason-help"
              onChange={(event) => {
                setReason(event.target.value);
                setMissing(false);
              }}
            />
            <p id="suspend-reason-help" className="text-xs text-muted-foreground">
              {t("backoffice:suspend.reasonHelp")}
            </p>
            {missing ? (
              <p className="text-sm text-destructive">{t("backoffice:suspend.reasonRequired")}</p>
            ) : null}
            {suspend.error ? (
              <p role="alert" className="text-sm text-destructive">
                {describeError(suspend.error, t)}
              </p>
            ) : null}
          </div>
        </div>
      }
      actions={
        <Button variant="destructive" loading={suspend.isPending} onClick={submit}>
          {t("backoffice:suspend.confirm")}
        </Button>
      }
    />
  );
}
