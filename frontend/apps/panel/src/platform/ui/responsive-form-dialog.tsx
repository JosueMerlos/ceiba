import { FormDialog, FormScreen, type FormDialogProps } from "@ceiba/ui";
import { useCompactScreen } from "./use-compact-screen";
import { useFormDialogLabels } from "./use-form-dialog-labels";

/**
 * A catalog form: the centered modal on a computer, the whole screen on a phone. Same props either way; `dirty`
 * (a one-step form with unsaved changes) only matters to the phone's close, which asks before leaving.
 */
export function ResponsiveFormDialog(props: FormDialogProps & { dirty?: boolean }) {
  const compact = useCompactScreen();
  const { screen } = useFormDialogLabels();
  return compact ? <FormScreen {...props} screenLabels={screen} /> : <FormDialog {...props} />;
}
