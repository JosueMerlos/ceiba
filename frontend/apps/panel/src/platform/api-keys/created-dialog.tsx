import { useTranslation } from "@ceiba/i18n";
import { Button, Checkbox, cn } from "@ceiba/ui";
import { useId, useState } from "react";
import { ACTION, KeyDialog } from "./key-dialog";

/** The second step of issuing: shows the key and, on closing, drops it from the mutation before leaving. */
export function IssuedKey({
  issued,
  onClose,
}: {
  issued: { data?: { data: { token: string } }; reset(): void };
  onClose(): void;
}) {
  return issued.data ? (
    <CreatedDialog
      token={issued.data.data.token}
      onClose={() => {
        issued.reset();
        onClose();
      }}
    />
  ) : null;
}

/** The only time the whole key is on screen: it closes once the person says it is stored. */
function CreatedDialog({ token, onClose }: { token: string; onClose(): void }) {
  const { t } = useTranslation("apiKeys");
  const [saved, setSaved] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const savedId = useId();
  const finish = () => {
    if (saved) onClose();
  };

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(token);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  return (
    <KeyDialog title={t("created.title")} onClose={finish}>
      <p className="text-muted-foreground">{t("created.once")}</p>
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border bg-muted/50 px-3.5 py-3">
        <code className="min-w-50 flex-1 font-mono text-sm font-semibold break-all select-all">
          {token}
        </code>
        <Button
          type="button"
          variant="outline"
          className="h-10 font-bold"
          onClick={() => void copyToken()}
        >
          {copy === "copied" ? t("created.copied") : t("created.copy")}
        </Button>
      </div>
      {copy === "failed" ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t("created.copyFailed")}
        </p>
      ) : null}
      <p className="rounded-xl bg-warning px-3.5 py-3 text-warning-foreground">
        {t("created.warning")}
      </p>
      <div className="flex min-h-11 items-center gap-2.5">
        <Checkbox
          id={savedId}
          checked={saved}
          onCheckedChange={(value) => setSaved(value === true)}
        />
        <label htmlFor={savedId}>{t("created.saved")}</label>
      </div>
      <div className="flex justify-end">
        {/* aria-disabled rather than disabled: it stays reachable, and says why nothing happens. */}
        <Button
          type="button"
          aria-disabled={!saved}
          className={cn(
            ACTION,
            "px-5.5",
            !saved && "bg-border text-muted-foreground shadow-none hover:bg-border",
          )}
          onClick={finish}
        >
          {t("created.done")}
        </Button>
      </div>
    </KeyDialog>
  );
}
