import { FormDialog, FormScreen, type FormDialogProps } from "@ceiba/ui";
import { useCompactScreenWhileOpen } from "./use-compact-screen";
import { useFormDialogLabels } from "./use-form-dialog-labels";

/**
 * A catalog form: the centered modal on a computer, the whole screen on a phone. Same props either way; `dirty`
 * (a one-step form with unsaved changes) only matters to the phone's close, which asks before leaving.
 */
export function ResponsiveFormDialog(
  props: FormDialogProps & { dirty?: boolean; recordChrome?: boolean },
) {
  const compact = useCompactScreenWhileOpen(props.open);
  const { screen } = useFormDialogLabels();
  return compact ? <FormScreen {...props} screenLabels={screen} /> : <FormDialog {...props} />;
}
