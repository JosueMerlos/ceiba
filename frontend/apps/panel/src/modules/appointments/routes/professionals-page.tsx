import { initials } from "@ceiba/ui";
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
} from "../api/professionals";
import { catalogStatusOf, useCatalogScope, type CatalogFilter } from "../api/shared";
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
import { ArchiveConfirm } from "../components/archive-confirm";
import { isUnlisted, useCatalogStatusList } from "../lib/use-catalog-status-list";
import { useOpenAgenda } from "../lib/use-open-agenda";
import { CatalogListLayout } from "../components/catalog-list-layout";

export function ProfessionalsPage() {
  const { t } = useTranslation(["appointments", "common"]);
  const canManage = useCan()("appointments.professional.manage");
  // Whoever can write no section of a professional only reads: no "Edit" in the detail.
  const canEdit = useProfessionalSections().length > 0;
  const { branch: workingBranch } = useContextBranch();
  const branchesQuery = useCompanyBranchesQuery();
  const branches = useMemo(() => branchesQuery.data?.data ?? [], [branchesQuery.data]);

  const [filter, setFilter] = useState<CatalogFilter>("active");
  const professionals = useProfessionalsQuery({ filter });
  const { id: linkedId } = useParams();
  const linked = useProfessionalQuery(linkedId, { enabled: isUnlisted(professionals, linkedId) });
  const update = useUpdateProfessional();
  const { path } = useCatalogScope();
  const openAgenda = useOpenAgenda();
  const catalog = useCatalogStatusList({
    entity: "professionals",
    filter,
    setFilter,
    list: professionals.data?.data,
    linked: linked.data?.data,
    canManage,
    canEdit,
    archive: useArchiveProfessional(),
    restore: useRestoreProfessional(),
    blockable: {
      setActive: async (id, active, at = { path }) => {
        await update.mutateAsync({ id, body: { active }, at });
        return at;
      },
      seeAgenda: openAgenda,
    },
    nameOf: (professional) => professional.display_name,
  });
  const { route, selected, filterChips, archivedNote } = catalog;
  const branchNames = useMemo(
    () => new Map(branches.map((branch) => [branch.id, branch.name])),
    [branches],
  );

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
        empty={catalog.empty}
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
              onArchive={catalog.archiveRecord}
              onRestore={catalog.restoreRecord}
            />
            {archivedNote}
          </>
        )}
      />

      {selected && !route.edited ? (
        <ProfessionalDetail
          professional={selected}
          branchNames={branchNames}
          workingBranch={workingBranch}
          onClose={route.close}
          actions={catalog.actionsFor(selected)}
          onReturnFocus={route.returnFocus}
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
      <ArchiveConfirm entity="professionals" {...catalog.archiveDialog} />
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}
