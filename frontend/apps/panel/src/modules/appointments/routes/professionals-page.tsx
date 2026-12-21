import { useTranslation } from "@ceiba/i18n";
import { useMemo, useState } from "react";
import { useContextBranch } from "../../../platform/context/use-context-branch";
import { useCan } from "../../../platform/permissions/can";
import { useParams } from "react-router";
import { useCompanyBranchesQuery } from "../api/catalog";
import {
  useArchiveProfessional,
  useProfessionalQuery,
  useProfessionalsQuery,
  useRestoreProfessional,
  useUpdateProfessional,
  type Professional,
} from "../api/professionals";
import { catalogStatusOf, type CatalogFilter } from "../api/shared";
import {
  CatalogArchivedNote,
  CatalogFilterChips,
  FilterEmpty,
  visibleFilters,
} from "../components/catalog-filter-chips";
import { useFollowLinkedFilter } from "../lib/use-follow-linked-filter";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { CatalogPanelAction } from "../components/catalog-detail-panel";
import { EmptyState } from "../../../platform/ui/empty-state";
import {
  EditProfessionalDialog,
  NewProfessionalDialog,
  useProfessionalSections,
} from "../components/professional-dialog";
import { ProfessionalDetail } from "../components/professional-detail";
import { ProfessionalsTable } from "../components/professionals-table";
import { CatalogPageHeader } from "../components/catalog-header-actions";
import { CatalogRowList } from "../components/catalog-row-list";
import { LeaveConfirm } from "../../../platform/ui/leave-confirm";
import { useCatalogRoute } from "../lib/use-catalog-route";
import { ArchiveConfirm } from "../components/archive-confirm";
import { useArchiveFlow } from "../lib/use-archive-flow";
import { useOpenAgenda } from "../lib/use-open-agenda";
import { initials } from "../../../platform/shell/initials";
import { CatalogListLayout } from "../components/catalog-list-layout";

export function ProfessionalsPage() {
  const { t } = useTranslation(["appointments", "common"]);
  const canManage = useCan()("appointments.professional.manage");
  // Whoever can write no section of a professional only reads: no "Edit" in the detail.
  const canEdit = useProfessionalSections().length > 0;
  const { branch: workingBranch } = useContextBranch();
  const branchesQuery = useCompanyBranchesQuery();
  const branches = useMemo(() => branchesQuery.data?.data ?? [], [branchesQuery.data]);

  const compact = useCompactScreen();
  const [filter, setFilter] = useState<CatalogFilter>("active");
  const professionals = useProfessionalsQuery({ filter });
  const archive = useArchiveProfessional();
  const restore = useRestoreProfessional();
  const list = professionals.data?.data;
  const { id: linkedId } = useParams();
  const listed = list?.find((item) => item.id === linkedId);
  const linked = useProfessionalQuery(linkedId ?? "", {
    enabled: linkedId !== undefined && professionals.isSuccess && listed === undefined,
  });
  useFollowLinkedFilter(linkedId, linked.data?.data, visibleFilters(canManage), setFilter);
  const route = useCatalogRoute(list, {
    base: "/professionals",
    canCreate: canManage,
    // An archived professional is only restored, never edited: not even through a link with ?form=edit.
    canEdit: canEdit && listed?.archived_at == null,
  });
  const { selected } = route;
  const branchNames = useMemo(
    () => new Map(branches.map((branch) => [branch.id, branch.name])),
    [branches],
  );

  const update = useUpdateProfessional();
  const openAgenda = useOpenAgenda();
  const archiveFlow = useArchiveFlow({
    archive,
    restore,
    setActive: (id, active) => update.mutateAsync({ id, body: { active } }),
    onArchived: (id) => {
      if (selected?.id === id) route.close();
    },
  });
  const named = (professional: Professional) => ({
    id: professional.id,
    name: professional.display_name,
  });
  const archiveProfessional = (professional: Professional) =>
    archiveFlow.request(named(professional));
  const restoreProfessional = (professional: Professional) =>
    archiveFlow.restore(named(professional));

  const changeFilter = (next: CatalogFilter) => {
    setFilter(next);
    if (selected) route.close();
  };
  const filterChips = (
    <CatalogFilterChips
      label={t("catalog.professionals.filtersLabel")}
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
            title={t("catalog.professionals.title")}
            description={t("catalog.professionals.description")}
            canManage={canManage}
            canEdit={canEdit}
            newLabel={t("catalog.professionals.new")}
            onNew={route.openNew}
          />
        }
        toolbar={filterChips}
        query={professionals}
        isEmpty={(result) => result.data.length === 0}
        empty={
          filter !== "active" ? (
            <FilterEmpty entity="professionals" filter={filter} />
          ) : (
            <EmptyState
              title={t("catalog.professionals.empty.title")}
              description={
                canManage
                  ? t("catalog.professionals.empty.description")
                  : t("catalog.professionals.empty.readOnlyDescription")
              }
              action={
                canManage
                  ? { label: t("catalog.professionals.empty.action"), onClick: route.openNew }
                  : undefined
              }
            />
          )
        }
        phone={(result) => (
          <>
            <CatalogRowList
              label={t("catalog.professionals.title")}
              rows={result.data.map((item) => {
                const names = item.branch_ids.flatMap((id) => branchNames.get(id) ?? []);
                return {
                  id: item.id,
                  name: item.display_name,
                  meta: [
                    names.length > 0 ? names.join(", ") : t("catalog.professionals.noBranches"),
                    t("catalog.professionals.servicesCount", { count: item.service_ids.length }),
                  ].join(" · "),
                  badge:
                    catalogStatusOf(item) === "active"
                      ? undefined
                      : t(`catalog.professionals.status.${catalogStatusOf(item)}`),
                };
              })}
              searchLabel={t("catalog.professionals.search")}
              noun={t("catalog.professionals.one")}
              filters={filterChips}
              avatar="round"
              initialsOf={initials}
              onSelect={route.select}
              newLabel={canManage ? t("catalog.professionals.new") : undefined}
              onNew={route.openNew}
            />
            {archivedNote}
          </>
        )}
        computer={(result) => (
          <>
            <ProfessionalsTable
              professionals={result.data}
              branchNames={branchNames}
              selectedId={selected?.id ?? null}
              canManage={canManage}
              onSelect={route.select}
              onArchive={archiveProfessional}
              onRestore={restoreProfessional}
            />
            {archivedNote}
          </>
        )}
      />

      {selected ? (
        <ProfessionalDetail
          professional={selected}
          branchNames={branchNames}
          workingBranch={workingBranch}
          onClose={route.close}
          footer={
            selected.archived_at ? (
              canManage ? (
                <CatalogPanelAction
                  disabled={restore.isPending}
                  onClick={() => restoreProfessional(selected)}
                >
                  {t("catalog.professionals.restore")}
                </CatalogPanelAction>
              ) : undefined
            ) : canEdit || canManage ? (
              <>
                {canEdit ? (
                  <CatalogPanelAction onClick={() => route.openEdit(selected)}>
                    {t("catalog.professionals.edit")}
                  </CatalogPanelAction>
                ) : null}
                {canManage ? (
                  <CatalogPanelAction secondary onClick={() => archiveProfessional(selected)}>
                    {t("catalog.professionals.archive")}
                  </CatalogPanelAction>
                ) : null}
              </>
            ) : undefined
          }
        />
      ) : null}

      {route.creating ? (
        <NewProfessionalDialog
          branches={branches}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
        />
      ) : null}
      {route.edited ? (
        <EditProfessionalDialog
          professional={route.edited}
          branches={branches}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
        />
      ) : null}
      <ArchiveConfirm entity="professionals" {...archiveFlow.dialog} onSeeAgenda={openAgenda} />
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}
