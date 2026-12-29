import { useTranslation } from "@ceiba/i18n";
import { Button, PageHeader } from "@ceiba/ui";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useMe } from "../../../platform/me/me-provider";
import { Can, useCan } from "../../../platform/permissions/can";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { useBranchSchedulesQueries, useCompanyBranchesQuery } from "../api/catalog";
import { BranchCards } from "../components/branch-cards";
import { BranchDetail } from "../components/branch-detail";
import { EditBranchDialog, NewBranchScreen } from "../components/branch-dialog";
import { BranchesTable, type BranchScheduleStatus } from "../components/branches-table";
import { CatalogRecordDetail } from "../components/catalog-record-detail";
import { LeaveConfirm } from "../../../platform/ui/leave-confirm";
import { EmptyState } from "../../../platform/ui/empty-state";
import { useCatalogRoute } from "../lib/use-catalog-route";
import { CatalogListLayout } from "../components/catalog-list-layout";
import { DEFAULT_TIME_ZONE } from "../lib/time-zones";

export function BranchesPage() {
  const { t } = useTranslation(["appointments", "common"]);
  const { context } = useMe();
  const can = useCan();
  const navigate = useNavigate();
  const compact = useCompactScreen();
  const branches = useCompanyBranchesQuery();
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

  const scheduleLink = selected ? `/branches/${selected.id}/schedule` : "";
  const editData =
    selected && canUpdate
      ? { label: t("catalog.branches.detail.editData"), onClick: () => route.openEdit(selected) }
      : undefined;
  // On a phone the screen's main button is the hours, and the data goes to the top bar.
  const branchActions = () => {
    if (!compact) return { primary: editData };
    const editHours = can("appointments.schedule.manage")
      ? {
          label: t("catalog.branches.detail.editHours"),
          onClick: () => void navigate(scheduleLink, { state: { pushed: true } }),
        }
      : undefined;
    return { primary: editHours, secondary: editData };
  };

  return (
    <>
      <CatalogListLayout
        detailOpen={selected !== undefined}
        header={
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
        }
        query={branches}
        isEmpty={(result) => result.data.length === 0}
        empty={
          <EmptyState
            title={t("catalog.branches.empty.title")}
            description={t("catalog.branches.empty.description")}
            // On a phone the floating button lives in the list: without branches this is the only way to the first one.
            action={
              canCreate ? { label: t("catalog.branches.new"), onClick: route.openNew } : undefined
            }
          />
        }
        phone={(result) => (
          <BranchCards
            branches={result.data}
            schedules={schedules.map((schedule) =>
              schedule.isSuccess ? schedule.data.data : null,
            )}
            now={now}
            onSelect={route.select}
            onNew={canCreate ? route.openNew : undefined}
          />
        )}
        computer={(result) => (
          <BranchesTable
            branches={result.data}
            scheduleStatuses={scheduleStatuses}
            selectedId={selected?.id ?? null}
            onSelect={route.select}
          />
        )}
      />

      {selected && !route.edited ? (
        <CatalogRecordDetail
          title={selected.name}
          subtitle={selected.address ?? undefined}
          listTitle={t("catalog.branches.title")}
          noAvatar
          onClose={route.close}
          onReturnFocus={route.returnFocus}
          details={[]}
          actions={branchActions()}
        >
          <BranchDetail key={selected.id} branch={selected} now={now} />
        </CatalogRecordDetail>
      ) : null}

      {route.creating ? (
        <NewBranchScreen
          defaultTimeZone={defaultTimeZone}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
          onDone={(id) => route.leaveTo(`/branches/${id}`)}
        />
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
