import { useTranslation } from "@ceiba/i18n";
import { Button } from "@ceiba/ui";
import type { ComponentProps, ReactNode } from "react";

interface DialogActionsProps extends ComponentProps<typeof Button> {
  help?: string;
  onCancel(): void;
  children: ReactNode;
}

/** The foot of a team dialog: what happens next, the way out and the answer. */
export function DialogActions({ help, onCancel, children, ...submit }: DialogActionsProps) {
  const { t } = useTranslation("common");
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5 border-t pt-4">
      {help ? <p className="flex-1 text-[0.8125rem] text-muted-foreground">{help}</p> : null}
      <Button type="button" variant="outline" disabled={submit.loading} onClick={onCancel}>
        {t("cancel")}
      </Button>
      <Button type="submit" {...submit}>
        {children}
      </Button>
    </div>
  );
}
