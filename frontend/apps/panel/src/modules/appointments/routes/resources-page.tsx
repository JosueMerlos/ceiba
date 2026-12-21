import { useTranslation } from "@ceiba/i18n";
import { PageHeader } from "@ceiba/ui";
import { initials } from "../../../platform/shell/initials";
import { ContextBranchGate } from "../../../platform/context/context-branch-gate";
import { useCan } from "../../../platform/permissions/can";
import type { Branch } from "../api/catalog";
import { resourceOwnerApi } from "../api/owners";
import {
  useArchiveResource,
  useResourceQuery,
  useResourcesQuery,
  useRestoreResource,
  useUpdateResource,
  type Resource,
} from "../api/resources";
import { catalogStatusOf, type CatalogFilter } from "../api/shared";
import {
  CatalogArchivedNote,
  CatalogFilterChips,
  FilterEmpty,
  visibleFilters,
} from "../components/catalog-filter-chips";
import { useFollowLinkedFilter } from "../lib/use-follow-linked-filter";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { useState } from "react";
import { useParams } from "react-router";
import { CatalogDetailPanel, CatalogPanelAction } from "../components/catalog-detail-panel";
import { EmptyState } from "../../../platform/ui/empty-state";
import { OwnerBranchReadSections } from "../components/owner-sections";
import { CatalogPageHeader } from "../components/catalog-header-actions";
import { CatalogRowList } from "../components/catalog-row-list";
import { LeaveConfirm } from "../../../platform/ui/leave-confirm";
import {
  EditResourceDialog,
  NewResourceDialog,
  useResourceSections,
} from "../components/resource-dialog";
import { ResourcesTable } from "../components/resources-table";
import { CatalogListLayout } from "../components/catalog-list-layout";
import { useCatalogRoute } from "../lib/use-catalog-route";
import { ArchiveConfirm } from "../components/archive-confirm";
import { useArchiveFlow } from "../lib/use-archive-flow";
import { useOpenAgenda } from "../lib/use-open-agenda";

/** Resources belong to a branch: under "All branches" (several of them) the page asks to pick one up top. */
export function ResourcesPage() {
  const { t } = useTranslation(["appointments", "common"]);
  return (
    <ContextBranchGate
      what={t("catalog.branchScope.resources")}
      header={
        <PageHeader
          title={t("catalog.resources.title")}
          description={t("catalog.resources.description")}
        />
      }
    >
      {(branch) => <BranchResources branch={branch} />}
    </ContextBranchGate>
  );
}

function BranchResources({ branch }: { branch: Branch }) {
  const { t } = useTranslation("appointments");
  const canManage = useCan()("appointments.resource.manage");
  const canEdit = useResourceSections().length > 0;

  const compact = useCompactScreen();
  const [filter, setFilter] = useState<CatalogFilter>("active");
  const resources = useResourcesQuery(branch.id, filter);
  const archive = useArchiveResource(branch.id);
  const restore = useRestoreResource(branch.id);
  const list = resources.data?.data;
  const { id: linkedId } = useParams();
  const listed = list?.find((item) => item.id === linkedId);
  const linked = useResourceQuery(branch.id, linkedId, {
    enabled: resources.isSuccess && listed === undefined,
  });
  useFollowLinkedFilter(linkedId, linked.data?.data, visibleFilters(canManage), setFilter);
  const route = useCatalogRoute(list, {
    base: "/resources",
    canCreate: canManage,
    // An archived resource is only restored, never edited: not even through a link with ?form=edit.
    canEdit: canEdit && listed?.archived_at == null,
  });
  const { selected } = route;

  const update = useUpdateResource(branch.id);
  const openAgenda = useOpenAgenda();
  const archiveFlow = useArchiveFlow({
    archive,
    restore,
    setActive: (id, active) => update.mutateAsync({ id, body: { active } }),
    onArchived: (id) => {
      if (selected?.id === id) route.close();
    },
  });
  const archiveResource = (resource: Resource) =>
    archiveFlow.request({ id: resource.id, name: resource.name });
  const restoreResource = (resource: Resource) =>
    archiveFlow.restore({ id: resource.id, name: resource.name });
  const changeFilter = (next: CatalogFilter) => {
    setFilter(next);
    if (selected) route.close();
  };
  const filterChips = (
    <CatalogFilterChips
      label={t("catalog.resources.filtersLabel")}
      value={filter}
      canManage={canManage}
      compact={compact}
      onChange={changeFilter}
    />
  );
  const archivedNote = filter === "archived" ? <CatalogArchivedNote /> : null;

  return (
    <>
      <CatalogListLayout
        detailOpen={selected !== undefined}
        header={
          <CatalogPageHeader
            title={t("catalog.resources.title")}
            description={t("catalog.resources.description")}
            canManage={canManage}
            canEdit={canEdit}
            newLabel={t("catalog.resources.new")}
            onNew={route.openNew}
          />
        }
        toolbar={filterChips}
        query={resources}
        isEmpty={(result) => result.data.length === 0}
        empty={
          filter !== "active" ? (
            <FilterEmpty entity="resources" filter={filter} />
          ) : (
            <EmptyState
              title={t("catalog.resources.empty.title")}
              description={
                canManage
                  ? t("catalog.resources.empty.description")
                  : t("catalog.resources.empty.readOnlyDescription")
              }
              action={
                canManage
                  ? { label: t("catalog.resources.empty.action"), onClick: route.openNew }
                  : undefined
              }
            />
          )
        }
        phone={(result) => (
          <>
            <CatalogRowList
              label={t("catalog.resources.title")}
              rows={result.data.map((item) => ({
                id: item.id,
                name: item.name,
                meta: t(`catalog.resources.kinds.${item.kind}`),
                badge:
                  catalogStatusOf(item) === "active"
                    ? undefined
                    : t(`catalog.resources.status.${catalogStatusOf(item)}`),
              }))}
              searchLabel={t("catalog.resources.search")}
              noun={t("catalog.resources.one")}
              filters={filterChips}
              initialsOf={initials}
              onSelect={route.select}
              newLabel={canManage ? t("catalog.resources.new") : undefined}
              onNew={route.openNew}
            />
            {archivedNote}
          </>
        )}
        computer={(result) => (
          <>
            <ResourcesTable
              resources={result.data}
              selectedId={selected?.id ?? null}
              canManage={canManage}
              onSelect={route.select}
              onArchive={archiveResource}
              onRestore={restoreResource}
            />
            {archivedNote}
          </>
        )}
      />

      {selected ? (
        <CatalogDetailPanel
          id="resource-panel"
          title={selected.name}
          listTitle={t("catalog.resources.title")}
          onClose={route.close}
          subtitle={t(`catalog.resources.kinds.${selected.kind}`)}
          details={
            catalogStatusOf(selected) === "active"
              ? []
              : [
                  {
                    label: t("catalog.resources.columns.status"),
                    value: t(`catalog.resources.status.${catalogStatusOf(selected)}`),
                  },
                ]
          }
          footer={
            selected.archived_at ? (
              canManage ? (
                <CatalogPanelAction
                  disabled={restore.isPending}
                  onClick={() => restoreResource(selected)}
                >
                  {t("catalog.resources.restore")}
                </CatalogPanelAction>
              ) : undefined
            ) : canEdit || canManage ? (
              <>
                {canEdit ? (
                  <CatalogPanelAction onClick={() => route.openEdit(selected)}>
                    {t("catalog.resources.edit")}
                  </CatalogPanelAction>
                ) : null}
                {canManage ? (
                  <CatalogPanelAction secondary onClick={() => archiveResource(selected)}>
                    {t("catalog.resources.archive")}
                  </CatalogPanelAction>
                ) : null}
              </>
            ) : undefined
          }
        >
          <OwnerBranchReadSections
            key={selected.id}
            api={resourceOwnerApi}
            ownerId={selected.id}
            branch={branch}
            ownerKind="resource"
          />
        </CatalogDetailPanel>
      ) : null}

      {route.creating ? (
        <NewResourceDialog
          branch={branch}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
        />
      ) : null}
      {route.edited ? (
        <EditResourceDialog
          branch={branch}
          resource={route.edited}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
        />
      ) : null}
      <ArchiveConfirm
        entity="resources"
        branchName={branch.name}
        {...archiveFlow.dialog}
        onSeeAgenda={openAgenda}
      />
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}
