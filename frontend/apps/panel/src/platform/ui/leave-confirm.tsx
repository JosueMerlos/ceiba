import { ConfirmDialog, ConfirmSheet } from "@ceiba/ui";
import { useRef } from "react";
import type { Blocker } from "react-router";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { useFormDialogLabels } from "../../../platform/ui/use-form-dialog-labels";

/** Asks before the browser's Back leaves a form with unsaved changes: a bottom sheet on a phone, a dialog otherwise. */
export function LeaveConfirm({ blocker }: { blocker: Blocker }) {
  const compact = useCompactScreen();
  const { screen } = useFormDialogLabels();
  const Confirm = compact ? ConfirmSheet : ConfirmDialog;
  // Confirming also closes the dialog in the same tick, while the blocker still reads "blocked": that close must not
  // cancel the navigation just let through.
  const proceeding = useRef(false);
  return (
    <Confirm
      open={blocker.state === "blocked"}
      onOpenChange={(open) => {
        if (!open && blocker.state === "blocked" && !proceeding.current) blocker.reset();
        proceeding.current = false;
      }}
      title={screen.leaveTitle}
      description={screen.leaveDescription}
      confirmLabel={screen.leaveLabel}
      cancelLabel={screen.keepEditingLabel}
      onConfirm={() => {
        proceeding.current = true;
        blocker.proceed?.();
      }}
    />
  );
}
