import { describeError, useNoShowBaselineMutation } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { ActionDialog, Button, Input, Label } from "@ceiba/ui";
import { useRef, useState } from "react";
import { parsePercent } from "../organizations/baseline";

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
          <div className="grid gap-1.5">
            <Label htmlFor="baseline-percent" className="font-semibold">
              {t("metrics:baseline.label")}
            </Label>
            <div className="flex h-(--input-height) w-32 items-center rounded-(--input-radius) border border-(--input-border) bg-card focus-within:ring-3 focus-within:ring-ring/30">
              <Input
                id="baseline-percent"
                type="number"
                min={0}
                max={100}
                step={1}
                value={text}
                aria-invalid={invalid}
                aria-describedby="baseline-help"
                className="h-full min-w-0 flex-1 border-0 bg-transparent font-semibold shadow-none focus-visible:ring-0"
                onChange={(event) => {
                  setText(event.target.value);
                  setInvalid(false);
                }}
              />
              <span className="pr-3.5 text-muted-foreground">%</span>
            </div>
            <p id="baseline-help" className="text-xs text-muted-foreground">
              {t("metrics:baseline.help")}
            </p>
            {invalid ? (
              <p role="alert" className="text-sm font-semibold text-destructive">
                {t("metrics:baseline.invalid")}
              </p>
            ) : null}
          </div>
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
