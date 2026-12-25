import { describeError, useNoShowBaselineMutation } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { ActionDialog, Button } from "@ceiba/ui";
import { useRef, useState } from "react";
import { parsePercent } from "../organizations/baseline";
import { Field } from "../organizations/field";

/** Mounted while open, so each opening starts from the saved figure. */
export function BaselineDialog({
  organizationId,
  current,
  onClose,
}: {
  organizationId: string;
  current: number | null;
  onClose(): void;
}) {
  const { t } = useTranslation(["metrics", "errors"]);
  const save = useNoShowBaselineMutation(organizationId);
  const [text, setText] = useState(current === null ? "" : String(current));
  const [invalid, setInvalid] = useState(false);
  // The mutation's state lags behind a double click.
  const sending = useRef(false);

  const send = (percent: number | null) => {
    if (sending.current) return;
    sending.current = true;
    save.mutate(percent, {
      onSuccess: onClose,
      onError: () => {
        sending.current = false;
      },
    });
  };
  const submit = () => {
    const percent = parsePercent(text);
    if (percent === null) return setInvalid(true);
    send(percent);
  };

  return (
    <ActionDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      busy={save.isPending}
      title={t("metrics:baseline.title")}
      cancelLabel={t("metrics:baseline.cancel")}
      className="sm:max-w-[480px]"
      description={
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field
            label={t("metrics:baseline.label")}
            help={t("metrics:baseline.help")}
            error={invalid ? t("metrics:baseline.invalid") : undefined}
            suffix="%"
            className="w-32"
            inputMode="numeric"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setInvalid(false);
            }}
          />
          <p className="rounded-xl bg-muted px-3.5 py-3 text-muted-foreground">
            {t("metrics:baseline.note")}
          </p>
          {save.error ? (
            <p role="alert" className="text-destructive">
              {describeError(save.error, t)}
            </p>
          ) : null}
        </form>
      }
      actions={
        <>
          {current === null ? null : (
            <Button
              variant="ghost"
              className="order-first text-destructive sm:mr-auto"
              disabled={save.isPending}
              onClick={() => send(null)}
            >
              {t("metrics:baseline.remove")}
            </Button>
          )}
          <Button loading={save.isPending} onClick={submit}>
            {t("metrics:baseline.save")}
          </Button>
        </>
      }
    />
  );
}
