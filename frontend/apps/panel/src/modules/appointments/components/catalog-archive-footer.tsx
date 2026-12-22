import { useTranslation } from "@ceiba/i18n";
import type { CatalogEntity } from "../api/shared";
import { CatalogPanelAction } from "./catalog-detail-panel";

/** The detail's actions on a catalog record: an archived one is only restored; a current one is edited or archived. */
export function CatalogArchiveFooter({
  entity,
  archived,
  canEdit,
  canManage,
  restoring,
  onRestore,
  onEdit,
  onArchive,
}: {
  entity: CatalogEntity;
  archived: boolean;
  canEdit: boolean;
  canManage: boolean;
  restoring: boolean;
  onRestore(): void;
  onEdit(): void;
  onArchive(): void;
}) {
  const { t } = useTranslation("appointments");
  if (archived) {
    return (
      <CatalogPanelAction disabled={restoring} onClick={onRestore}>
        {t(`catalog.${entity}.restore`)}
      </CatalogPanelAction>
    );
  }
  return (
    <>
      {canEdit ? (
        <CatalogPanelAction onClick={onEdit}>{t(`catalog.${entity}.edit`)}</CatalogPanelAction>
      ) : null}
      {canManage ? (
        <CatalogPanelAction secondary onClick={onArchive}>
          {t(`catalog.${entity}.archive`)}
        </CatalogPanelAction>
      ) : null}
    </>
  );
}
