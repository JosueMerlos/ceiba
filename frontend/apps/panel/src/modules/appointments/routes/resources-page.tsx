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
} from "../api/resources";
import { catalogStatusOf, useCatalogScope, type CatalogFilter } from "../api/shared";
import { useState } from "react";
import { useParams } from "react-router";
import { CatalogDetailPanel } from "../components/catalog-detail-panel";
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
import { ArchiveConfirm } from "../components/archive-confirm";
import { isUnlisted, useCatalogStatusList } from "../lib/use-catalog-status-list";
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

  const [filter, setFilter] = useState<CatalogFilter>("active");
  const resources = useResourcesQuery(branch.id, filter);
  const { id: linkedId } = useParams();
  const linked = useResourceQuery(branch.id, linkedId, {
    enabled: isUnlisted(resources, linkedId),
  });
  const update = useUpdateResource(branch.id);
  const { path } = useCatalogScope();
  const openAgenda = useOpenAgenda();
  const catalog = useCatalogStatusList({
    entity: "resources",
    filter,
    setFilter,
    list: resources.data?.data,
    linked: linked.data?.data,
    canManage,
    canEdit,
    archive: useArchiveResource(branch.id),
    restore: useRestoreResource(branch.id),
    blockable: {
      setActive: async (id, active, at = { path, branchId: branch.id }) => {
        await update.mutateAsync({ id, body: { active }, at });
        return at;
      },
      seeAgenda: openAgenda,
    },
    nameOf: (resource) => resource.name,
  });
  const { route, selected, filterChips, archivedNote } = catalog;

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
        empty={catalog.empty}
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
              onArchive={catalog.archiveRecord}
              onRestore={catalog.restoreRecord}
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
          footer={catalog.footerFor(selected)}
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
      <ArchiveConfirm entity="resources" branchName={branch.name} {...catalog.archiveDialog} />
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}
