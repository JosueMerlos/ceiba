import { useTranslation } from "@ceiba/i18n";
import { BackupCodeList, Button, Checkbox, Label, cn, toast } from "@ceiba/ui";
import { Check } from "lucide-react";
import { useId, useState } from "react";

/** The backup codes, shown once, with the person saying they kept them before going on. */
export function BackupCodesStep({ codes, onDone }: { codes: string[]; onDone(): void }) {
  const { t } = useTranslation("invitation");
  const [saved, setSaved] = useState(false);
  const id = useId();

  return (
    <div className="grid gap-5">
      <span
        aria-hidden="true"
        className="grid size-12 place-items-center rounded-full bg-accent text-primary"
      >
        <Check className="size-6" />
      </span>
      <header className="grid gap-2">
        <h1 className="font-display text-[1.75rem] leading-tight font-semibold">
          {t("totp.savedTitle", { count: codes.length })}
        </h1>
        <p className="text-muted-foreground">{t("totp.savedIntro")}</p>
      </header>
      <BackupCodeList
        codes={codes}
        labels={{
          title: t("totp.codesTitle"),
          help: t("totp.codesHelp"),
          download: t("totp.download"),
          copy: t("totp.copy"),
          fileName: t("totp.fileName"),
        }}
        onCopied={() => toast.success(t("totp.copied"))}
        onCopyFailed={() => toast.error(t("totp.copyFailed"))}
      />
      <div className="flex min-h-11 items-center gap-2.5">
        <Checkbox id={id} checked={saved} onCheckedChange={(value) => setSaved(value === true)} />
        <Label htmlFor={id} className="font-normal">
          {t("totp.saved")}
        </Label>
      </div>
      <Button
        type="button"
        size="lg"
        aria-disabled={!saved}
        className={cn(!saved && "bg-muted text-muted-foreground hover:bg-muted")}
        onClick={() => saved && onDone()}
      >
        {t("totp.enter")}
      </Button>
    </div>
  );
}
