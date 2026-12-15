import { useTranslation } from "@ceiba/i18n";
import { Button, PageHeader } from "@ceiba/ui";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useMe } from "../../../platform/me/me-provider";
import { Can, useCan } from "../../../platform/permissions/can";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import {
  useBranchSchedulesQueries,
  useCompanyBranchesQuery,
  useCreateBranch,
} from "../api/catalog";
import { BranchCards } from "../components/branch-cards";
import { BranchDetail } from "../components/branch-detail";
import { EditBranchDialog, NewBranchScreen } from "../components/branch-dialog";
import { BranchForm, type BranchCreateValues } from "../components/branch-form";
import { BranchesTable, type BranchScheduleStatus } from "../components/branches-table";
import { CatalogAside } from "../components/catalog-aside";
import { CatalogDetailPanel, CatalogPanelAction } from "../components/catalog-detail-panel";
import { LeaveConfirm } from "../components/leave-confirm";
import { EmptyState } from "../../../platform/ui/empty-state";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { useCatalogRoute } from "../lib/use-catalog-route";
import { DEFAULT_TIME_ZONE } from "../lib/time-zones";

export function BranchesPage() {
  const { t } = useTranslation(["appointments", "common"]);
  const { context } = useMe();
  const can = useCan();
  const navigate = useNavigate();
  const compact = useCompactScreen();
  const branches = useCompanyBranchesQuery();
  const create = useCreateBranch();
  const canCreate = can("platform.branch.create");
  const canUpdate = can("platform.branch.update");
  const route = useCatalogRoute(branches.data?.data, {
    base: "/branches",
    canCreate,
    canEdit: canUpdate,
  });
  const { selected } = route;
  const list = branches.data?.data ?? [];
  const schedules = useBranchSchedulesQueries(
    list.map((branch) => branch.id),
    { enabled: can("appointments.schedule.read") },
  );
  const scheduleStatuses = schedules.map((schedule): BranchScheduleStatus => {
    if (!schedule.isSuccess) return null;
    return schedule.data.data.length > 0 ? "configured" : "closed";
  });
  // Today's hours and "open now" are read once per visit: a card does not tick by itself.
  const [now] = useState(() => new Date());
  const defaultTimeZone = context.branch?.time_zone ?? DEFAULT_TIME_ZONE;

  async function createBranch(values: BranchCreateValues, idempotencyKey: string) {
    const created = await create.mutateAsync({ body: values, idempotencyKey });
    // A branch is born without hours (closed): the next step is always to set them.
    await navigate(`/branches/${created.data.id}/schedule`);
  }

  // On a phone the detail takes the whole screen: the list behind it is not rendered.
  const listHidden = compact && selected !== undefined;
  const scheduleLink = selected ? `/branches/${selected.id}/schedule` : "";
  const editData = selected && canUpdate ? () => route.openEdit(selected) : undefined;

  return (
    <>
      {listHidden ? null : (
        <PageHeader
          title={t("catalog.branches.title")}
          description={compact ? undefined : t("catalog.branches.description")}
          actions={
            compact ? undefined : (
              <Can permission="platform.branch.create">
                <Button type="button" onClick={route.openNew}>
                  <Plus aria-hidden="true" />
                  {t("catalog.branches.new")}
                </Button>
              </Can>
            )
          }
        />
      )}

      {listHidden ? null : (
        <QueryBoundary
          query={branches}
          isEmpty={(result) => result.data.length === 0}
          empty={
            <EmptyState
              title={t("catalog.branches.empty.title")}
              description={t("catalog.branches.empty.description")}
            />
          }
        >
          {(result) =>
            compact ? (
              <BranchCards
                branches={result.data}
                schedules={schedules.map((schedule) =>
                  schedule.isSuccess ? schedule.data.data : null,
                )}
                now={now}
                onSelect={route.select}
                onNew={canCreate ? route.openNew : undefined}
              />
            ) : (
              <BranchesTable
                branches={result.data}
                scheduleStatuses={scheduleStatuses}
                selectedId={selected?.id ?? null}
                onSelect={route.select}
              />
            )
          }
        </QueryBoundary>
      )}

      {selected ? (
        <CatalogDetailPanel
          id="branch-panel"
          title={selected.name}
          subtitle={selected.address ?? undefined}
          listTitle={t("catalog.branches.title")}
          noAvatar
          onClose={route.close}
          details={[]}
          headerAction={
            compact && editData ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11 px-3 font-bold text-primary"
                onClick={editData}
              >
                {t("catalog.branches.detail.editData")}
              </Button>
            ) : undefined
          }
          footer={
            compact ? (
              can("appointments.schedule.manage") ? (
                <CatalogPanelAction onClick={() => void navigate(scheduleLink)}>
                  {t("catalog.branches.detail.editHours")}
                </CatalogPanelAction>
              ) : undefined
            ) : editData ? (
              <CatalogPanelAction onClick={editData}>
                {t("catalog.branches.detail.editData")}
              </CatalogPanelAction>
            ) : undefined
          }
        >
          <BranchDetail key={selected.id} branch={selected} now={now} />
        </CatalogDetailPanel>
      ) : null}

      {route.creating && compact ? (
        <NewBranchScreen
          defaultTimeZone={defaultTimeZone}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
          onDone={(id) => route.leaveTo(`/branches/${id}`)}
        />
      ) : null}
      {route.creating && !compact ? (
        <CatalogAside
          id="branch-panel-new"
          title={t("catalog.branches.panelNewTitle")}
          onClose={() => route.onOpenChange(false)}
        >
          <BranchForm mode="create" defaultTimeZone={defaultTimeZone} onSubmit={createBranch} />
        </CatalogAside>
      ) : null}
      {route.edited ? (
        <EditBranchDialog
          branch={route.edited}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
        />
      ) : null}
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}
