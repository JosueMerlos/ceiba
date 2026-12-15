import { useTranslation } from "@ceiba/i18n";
import { PageHeader, toast } from "@ceiba/ui";
import { initials } from "../../../platform/shell/initials";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { ContextBranchGate } from "../../../platform/context/context-branch-gate";
import { useCan } from "../../../platform/permissions/can";
import type { Branch } from "../api/catalog";
import { resourceOwnerApi } from "../api/owners";
import { useArchiveResource, useResourcesQuery, type Resource } from "../api/resources";
import { CatalogDetailPanel, CatalogPanelAction } from "../components/catalog-detail-panel";
import { EmptyState } from "../../../platform/ui/empty-state";
import { OwnerBranchReadSections } from "../components/owner-sections";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { CatalogPageHeader } from "../components/catalog-header-actions";
import { CatalogRowList } from "../components/catalog-row-list";
import { LeaveConfirm } from "../components/leave-confirm";
import {
  EditResourceDialog,
  NewResourceDialog,
  useResourceSections,
} from "../components/resource-dialog";
import { ResourcesTable } from "../components/resources-table";
import { useCatalogRoute } from "../lib/use-catalog-route";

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

  const resources = useResourcesQuery(branch.id);
  const archive = useArchiveResource(branch.id);
  const compact = useCompactScreen();
  const route = useCatalogRoute(resources.data?.data, {
    base: "/resources",
    canCreate: canManage,
    canEdit,
  });
  const { selected } = route;
  // On a phone the detail takes the whole screen: the list behind it is not rendered.
  const listHidden = compact && selected !== undefined;

  return (
    <>
      {listHidden ? null : (
        <CatalogPageHeader
          title={t("catalog.resources.title")}
          description={t("catalog.resources.description")}
          canManage={canManage}
          canEdit={canEdit}
          newLabel={t("catalog.resources.new")}
          onNew={route.openNew}
        />
      )}

      {listHidden ? null : (
        <QueryBoundary
          query={resources}
          isEmpty={(result) => result.data.length === 0}
          empty={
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
          }
        >
          {(result) =>
            compact ? (
              <CatalogRowList
                label={t("catalog.resources.title")}
                rows={result.data.map((item) => ({
                  id: item.id,
                  name: item.name,
                  meta: t(`catalog.resources.kinds.${item.kind}`),
                  badge: item.active ? undefined : t("catalog.resources.status.paused"),
                }))}
                searchLabel={t("catalog.resources.search")}
                noun={t("catalog.resources.one")}
                initialsOf={initials}
                onSelect={route.select}
                newLabel={canManage ? t("catalog.resources.new") : undefined}
                onNew={route.openNew}
              />
            ) : (
              <ResourcesTable
                resources={result.data}
                selectedId={selected?.id ?? null}
                canManage={canManage}
                onSelect={route.select}
                onArchive={(resource: Resource) =>
                  archive.mutate(resource.id, {
                    onSuccess: () => toast.success(t("catalog.resources.archived")),
                  })
                }
              />
            )
          }
        </QueryBoundary>
      )}

      {selected ? (
        <CatalogDetailPanel
          id="resource-panel"
          title={selected.name}
          listTitle={t("catalog.resources.title")}
          onClose={route.close}
          subtitle={t(`catalog.resources.kinds.${selected.kind}`)}
          details={
            selected.active
              ? []
              : [
                  {
                    label: t("catalog.resources.columns.status"),
                    value: t("catalog.resources.status.paused"),
                  },
                ]
          }
          footer={
            canEdit ? (
              <CatalogPanelAction onClick={() => route.openEdit(selected)}>
                {t("catalog.resources.edit")}
              </CatalogPanelAction>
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
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}
