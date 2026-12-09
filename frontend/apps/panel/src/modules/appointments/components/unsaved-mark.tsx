import { useTranslation } from "@ceiba/i18n";

/** «● Cambios sin guardar»: the start of a footer whose form differs from what is saved. */
export function UnsavedMark() {
  const { t } = useTranslation("appointments");
  return (
    <span className="inline-flex items-center gap-1.5 text-override-foreground">
      <span aria-hidden="true" className="size-[7px] rounded-full bg-(--appointment-pending-dot)" />
      {t("catalog.schedule.unsaved")}
    </span>
  );
}

/** The edit modals' footer note: which tab the button saves and, once it changed, that it is not saved yet. */
export function TabNote({ tab, dirty }: { tab: string; dirty: boolean }) {
  const { t } = useTranslation("common");
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      {dirty ? <UnsavedMark /> : null}
      <span>{t("formDialog.tabNote", { tab })}</span>
    </span>
  );
}
