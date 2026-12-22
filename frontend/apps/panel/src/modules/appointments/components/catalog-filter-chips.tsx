import { useTranslation } from "@ceiba/i18n";
import { ToggleGroup, ToggleGroupItem } from "@ceiba/ui";
import { EmptyState } from "../../../platform/ui/empty-state";
import { CATALOG_FILTERS, type CatalogEntity, type CatalogFilter } from "../api/shared";

/**
 * Activos / Pausados / Archivados over a catalog list: above the computer's table, inside the phone's list. Archived
 * records can only be restored, which is managing: whoever just reads gets no use from that view, so it is left out.
 */
export function CatalogFilterChips({
  label,
  value,
  canManage,
  compact,
  onChange,
}: {
  /** The group's accessible name: "Estado de los servicios". */
  label: string;
  value: CatalogFilter;
  canManage: boolean;
  compact: boolean;
  onChange(filter: CatalogFilter): void;
}) {
  const { t } = useTranslation("appointments");
  return (
    <ToggleGroup
      value={value}
      onValueChange={(next) => onChange(next as CatalogFilter)}
      aria-label={label}
      className={compact ? "flex-nowrap overflow-x-auto" : "mb-4"}
    >
      {visibleFilters(canManage).map((item) => (
        <ToggleGroupItem key={item} value={item}>
          {t(`catalog.statusFilters.${item}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** The filters a role sees: without managing, no «Archivados». */
export const visibleFilters = (canManage: boolean) =>
  CATALOG_FILTERS.filter((item) => canManage || item !== "archived");

/** Under the «Archivados» list: what archiving means and what restoring brings back. */
export function CatalogArchivedNote() {
  const { t } = useTranslation("appointments");
  return (
    <p className="mt-4 text-[0.8125rem] text-muted-foreground">
      {t("catalog.archive.archivedNote")}
    </p>
  );
}

/** The empty «Pausados» or «Archivados» list: what the view is for, since there is nothing in it yet. */
export function FilterEmpty({
  entity,
  filter,
}: {
  entity: CatalogEntity;
  filter: "paused" | "archived";
}) {
  const { t } = useTranslation("appointments");
  const key = filter === "paused" ? "emptyPaused" : "emptyArchived";
  return (
    <EmptyState
      title={t(`catalog.${entity}.${key}.title`)}
      description={t(`catalog.${entity}.${key}.description`)}
    />
  );
}
