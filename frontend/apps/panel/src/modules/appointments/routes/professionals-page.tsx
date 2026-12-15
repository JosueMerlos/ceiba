import { useTranslation } from "@ceiba/i18n";
import { toast } from "@ceiba/ui";
import { useMemo } from "react";
import { useContextBranch } from "../../../platform/context/use-context-branch";
import { useCan } from "../../../platform/permissions/can";
import { useCompanyBranchesQuery } from "../api/catalog";
import {
  useArchiveProfessional,
  useProfessionalsQuery,
  type Professional,
} from "../api/professionals";
import { CatalogPanelAction } from "../components/catalog-detail-panel";
import { EmptyState } from "../../../platform/ui/empty-state";
import {
  EditProfessionalDialog,
  NewProfessionalDialog,
  useProfessionalSections,
} from "../components/professional-dialog";
import { ProfessionalDetail } from "../components/professional-detail";
import { ProfessionalsTable } from "../components/professionals-table";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { CatalogPageHeader } from "../components/catalog-header-actions";
import { CatalogRowList } from "../components/catalog-row-list";
import { LeaveConfirm } from "../components/leave-confirm";
import { useCatalogRoute } from "../lib/use-catalog-route";
import { initials } from "../../../platform/shell/initials";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";

export function ProfessionalsPage() {
  const { t } = useTranslation(["appointments", "common"]);
  const canManage = useCan()("appointments.professional.manage");
  // Whoever can write no section of a professional only reads: no "Edit" in the detail.
  const canEdit = useProfessionalSections().length > 0;
  const { branch: workingBranch } = useContextBranch();
  const branchesQuery = useCompanyBranchesQuery();
  const branches = useMemo(() => branchesQuery.data?.data ?? [], [branchesQuery.data]);

  const professionals = useProfessionalsQuery();
  const archive = useArchiveProfessional();
  const compact = useCompactScreen();
  const route = useCatalogRoute(professionals.data?.data, {
    base: "/professionals",
    canCreate: canManage,
    canEdit,
  });
  const { selected } = route;
  const branchNames = useMemo(
    () => new Map(branches.map((branch) => [branch.id, branch.name])),
    [branches],
  );

  const archiveProfessional = (professional: Professional) =>
    archive.mutate(professional.id, {
      onSuccess: () => toast.success(t("catalog.professionals.archived")),
    });

  // On a phone the detail takes the whole screen: the list behind it is not rendered.
  const listHidden = compact && selected !== undefined;

  return (
    <>
      {listHidden ? null : (
        <CatalogPageHeader
          title={t("catalog.professionals.title")}
          description={t("catalog.professionals.description")}
          canManage={canManage}
          canEdit={canEdit}
          newLabel={t("catalog.professionals.new")}
          onNew={route.openNew}
        />
      )}

      {listHidden ? null : (
        <QueryBoundary
          query={professionals}
          isEmpty={(result) => result.data.length === 0}
          empty={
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
          }
        >
          {(result) =>
            compact ? (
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
                    badge: item.active ? undefined : t("catalog.professionals.status.paused"),
                  };
                })}
                searchLabel={t("catalog.professionals.search")}
                noun={t("catalog.professionals.one")}
                avatar="round"
                initialsOf={initials}
                onSelect={route.select}
                newLabel={canManage ? t("catalog.professionals.new") : undefined}
                onNew={route.openNew}
              />
            ) : (
              <ProfessionalsTable
                professionals={result.data}
                branchNames={branchNames}
                selectedId={selected?.id ?? null}
                canManage={canManage}
                onSelect={route.select}
                onArchive={archiveProfessional}
              />
            )
          }
        </QueryBoundary>
      )}

      {selected ? (
        <ProfessionalDetail
          professional={selected}
          branchNames={branchNames}
          workingBranch={workingBranch}
          onClose={route.close}
          footer={
            canEdit ? (
              <CatalogPanelAction onClick={() => route.openEdit(selected)}>
                {t("catalog.professionals.edit")}
              </CatalogPanelAction>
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
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}
