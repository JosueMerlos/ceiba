import { describeError, useEnterSupportMutation, type SupportDuration } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  RadioGroup,
  RadioGroupItem,
  Textarea,
} from "@ceiba/ui";
import { Lock } from "lucide-react";
import { useState } from "react";

const MIN_REASON = 20;
const DURATIONS = [30, 60, 240] as const;

export function SupportDialog({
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
  const { t } = useTranslation("common");
  // Closing mid-request would leave the access open and its tab blank: the form that handles both would be gone.
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent closeLabel={t("close")}>
        <div aria-hidden="true" className="-mx-6 -mt-6 h-1.5 bg-highlight" />
        {/* Mounted only while open: every opening starts clean, and the handoff link does not survive it. */}
        <SupportForm
          organizationId={organizationId}
          name={name}
          onBusyChange={setBusy}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function SupportForm({
  organizationId,
  name,
  onBusyChange,
  onDone,
}: {
  organizationId: string;
  name: string;
  onBusyChange(busy: boolean): void;
  onDone(): void;
}) {
  const { t } = useTranslation(["backoffice", "errors"]);
  const enter = useEnterSupportMutation(organizationId);
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState<SupportDuration>(60);
  const [short, setShort] = useState(false);
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);

  const missing = MIN_REASON - reason.trim().length;

  const submit = () => {
    if (reason.trim().length < MIN_REASON) return setShort(true);
    // Opened inside the click: after the request answers, the browser would block it.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    onBusyChange(true);
    enter.mutate(
      { reason: reason.trim(), duration_minutes: minutes },
      {
        onSuccess: (handoff) => {
          if (!tab) return setBlockedUrl(handoff.url);
          tab.location.replace(handoff.url);
          onDone();
        },
        onError: () => tab?.close(),
        onSettled: () => onBusyChange(false),
      },
    );
  };

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("backoffice:support.title", { name })}</DialogTitle>
        <DialogDescription>{t("backoffice:support.intro")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="support-reason">{t("backoffice:support.reason")}</Label>
        <Textarea
          id="support-reason"
          maxLength={500}
          placeholder={t("backoffice:support.reasonHelp")}
          value={reason}
          aria-invalid={short}
          onChange={(event) => {
            setReason(event.target.value);
            setShort(false);
          }}
        />
        {short ? (
          <p className="text-sm text-destructive">
            {t("backoffice:support.reasonShort", { min: MIN_REASON })}
          </p>
        ) : missing > 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("backoffice:support.reasonMissing", { count: missing })}
          </p>
        ) : null}
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">{t("backoffice:support.duration")}</legend>
        <RadioGroup
          className="grid grid-cols-3 gap-2"
          value={String(minutes)}
          onValueChange={(value) => setMinutes(Number(value) as SupportDuration)}
        >
          {DURATIONS.map((option) => (
            // The item is the whole chip: it has no dot of its own.
            <RadioGroupItem
              key={option}
              value={String(option)}
              className="justify-center rounded-lg px-3.5 py-2.5 text-sm font-bold"
            >
              {t(`backoffice:support.minutes${option}`)}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </fieldset>
      <p className="flex items-start gap-2.5 rounded-xl bg-warning p-3.5 text-sm leading-relaxed text-warning-foreground">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {t("backoffice:support.warning")}
      </p>
      {enter.error ? (
        <p role="alert" className="text-sm text-destructive">
          {describeError(enter.error, t)}
        </p>
      ) : null}
      {blockedUrl ? (
        <div className="grid gap-1 text-sm">
          <p>{t("backoffice:support.blocked")}</p>
          <a
            href={blockedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline underline-offset-4"
            onClick={onDone}
          >
            {t("backoffice:support.openLink")}
          </a>
        </div>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={enter.isPending} onClick={onDone}>
          {t("backoffice:support.cancel")}
        </Button>
        <Button type="submit" variant="dark" loading={enter.isPending} disabled={!!blockedUrl}>
          {t("backoffice:support.confirm")}
        </Button>
      </DialogFooter>
    </form>
  );
}
