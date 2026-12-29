export interface RecordAction {
  label: string;
  onClick(): void;
  disabled?: boolean;
  /** An action that takes the record away: red, and never the main button. */
  danger?: boolean;
}

export interface RecordActions {
  primary?: RecordAction;
  secondary?: RecordAction;
}

/** A catalog record's actions: an archived one is only restored; a current one is edited or archived. */
export function recordActions({
  labels,
  archived,
  canEdit,
  canManage,
  restoring,
  onEdit,
  onArchive,
  onRestore,
}: {
  labels: { edit: string; archive: string; restore: string };
  archived: boolean;
  canEdit: boolean;
  canManage: boolean;
  restoring: boolean;
  onEdit(): void;
  onArchive(): void;
  onRestore(): void;
}): RecordActions {
  if (archived) {
    return canManage
      ? { primary: { label: labels.restore, onClick: onRestore, disabled: restoring } }
      : {};
  }
  return {
    ...(canEdit ? { primary: { label: labels.edit, onClick: onEdit } } : {}),
    ...(canManage
      ? { secondary: { label: labels.archive, onClick: onArchive, danger: true } }
      : {}),
  };
}
