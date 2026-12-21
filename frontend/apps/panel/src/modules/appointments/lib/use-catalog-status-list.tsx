import { useTranslation } from "@ceiba/i18n";
import type { ReactNode } from "react";
import { useParams } from "react-router";
import { EmptyState } from "../../../platform/ui/empty-state";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import type { CatalogEntity, CatalogFilter } from "../api/shared";
import { CatalogArchiveFooter } from "../components/catalog-archive-footer";
import {
  CatalogArchivedNote,
  CatalogFilterChips,
  FilterEmpty,
  visibleFilters,
} from "../components/catalog-filter-chips";
import { useArchiveFlow, type Archivable } from "./use-archive-flow";
import { useCatalogRoute } from "./use-catalog-route";
import { useFollowLinkedFilter } from "./use-follow-linked-filter";

interface CatalogRecord {
  id: string;
  archived_at: string | null;
  active: boolean;
}

type ArchiveFlowOptions = Parameters<typeof useArchiveFlow>[0];

interface CatalogStatusListOptions<T extends CatalogRecord> {
  entity: CatalogEntity;
  filter: CatalogFilter;
  setFilter(filter: CatalogFilter): void;
  /** The list under `filter`; undefined while it loads. */
  list: readonly T[] | undefined;
  /** The record in the URL read on its own, when the list does not hold it (see `isUnlisted`). */
  linked: T | undefined;
  canManage: boolean;
  /** Whether the user may edit a current record; an archived one is only restored. */
  canEdit: boolean;
  archive: ArchiveFlowOptions["archive"];
  restore: ArchiveFlowOptions["restore"];
  blockable?: ArchiveFlowOptions["blockable"];
  nameOf(record: T): string;
}

/** Whether the record in the URL needs its own request: the list has loaded and does not hold it. */
export const isUnlisted = (
  list: { isSuccess: boolean; data?: { data: readonly { id: string }[] } },
  linkedId: string | undefined,
) => list.isSuccess && !list.data?.data.some((item) => item.id === linkedId);

/**
 * A catalog list by state (Activos / Pausados / Archivados): the chips, the empty view of each state, the open record
 * kept in the URL (moving the list to a linked record's state) and archiving and restoring from the table or the detail.
 */
export function useCatalogStatusList<T extends CatalogRecord>({
  entity,
  filter,
  setFilter,
  list,
  linked,
  canManage,
  canEdit,
  archive,
  restore,
  blockable,
  nameOf,
}: CatalogStatusListOptions<T>) {
  const { t } = useTranslation("appointments");
  const compact = useCompactScreen();
  const { id: linkedId } = useParams();
  const listed = list?.find((item) => item.id === linkedId);
  useFollowLinkedFilter(linkedId, linked, visibleFilters(canManage), setFilter);
  const route = useCatalogRoute(list, {
    base: `/${entity}`,
    canCreate: canManage,
    // An archived record is only restored, never edited: not even through a link with ?form=edit.
    canEdit: canEdit && listed?.archived_at == null,
  });
  const { selected } = route;

  const archiveFlow = useArchiveFlow({
    archive,
    restore,
    blockable,
    onArchived: (id) => {
      if (selected?.id === id) route.close();
    },
  });
  const named = (record: T): Archivable => ({
    id: record.id,
    name: nameOf(record),
    active: record.active,
  });
  const archiveRecord = (record: T) => archiveFlow.request(named(record));
  const restoreRecord = (record: T) => archiveFlow.restore(named(record));

  const changeFilter = (next: CatalogFilter) => {
    setFilter(next);
    if (selected) route.close();
  };
  const filterChips = (
    <CatalogFilterChips
      label={t(`catalog.${entity}.filtersLabel`)}
      value={filter}
      canManage={canManage}
      compact={compact}
      onChange={changeFilter}
    />
  );

  const empty =
    filter === "active" ? (
      <EmptyState
        title={t(`catalog.${entity}.empty.title`)}
        description={
          canManage
            ? t(`catalog.${entity}.empty.description`)
            : t(`catalog.${entity}.empty.readOnlyDescription`)
        }
        action={
          canManage
            ? { label: t(`catalog.${entity}.empty.action`), onClick: route.openNew }
            : undefined
        }
      />
    ) : (
      <FilterEmpty entity={entity} filter={filter} />
    );

  /** Undefined when the user can do nothing with the record: the phone's detail then says it is read only. */
  const footerFor = (record: T): ReactNode => {
    const archived = record.archived_at != null;
    if (archived ? !canManage : !(canEdit || canManage)) return undefined;
    return (
      <CatalogArchiveFooter
        entity={entity}
        archived={archived}
        canEdit={canEdit}
        canManage={canManage}
        restoring={archiveFlow.restoring}
        onRestore={() => restoreRecord(record)}
        onEdit={() => route.openEdit(record)}
        onArchive={() => archiveRecord(record)}
      />
    );
  };

  return {
    route,
    selected,
    filterChips,
    archivedNote: filter === "archived" ? <CatalogArchivedNote /> : null,
    empty,
    archiveRecord,
    restoreRecord,
    footerFor,
    archiveDialog: archiveFlow.dialog,
  };
}
