import { useTranslation } from "@ceiba/i18n";
import { Button, PageHeader } from "@ceiba/ui";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useMe } from "../../../platform/me/me-provider";
import { Can, useCan } from "../../../platform/permissions/can";
import {
  useCompactScreen,
  useCompactScreenWhileOpen,
} from "../../../platform/ui/use-compact-screen";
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
    route.leaveTo(`/branches/${created.data.id}/schedule`);
  }

  const scheduleLink = selected ? `/branches/${selected.id}/schedule` : "";
  const editData = selected && canUpdate ? () => route.openEdit(selected) : undefined;

  // The two creation flows differ (two steps over the whole screen, or the side panel): one is kept until it closes.
  const createOnPhone = useCompactScreenWhileOpen(route.creating);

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
                <CatalogPanelAction
                  onClick={() => void navigate(scheduleLink, { state: { pushed: true } })}
                >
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

      {route.creating && createOnPhone ? (
        <NewBranchScreen
          defaultTimeZone={defaultTimeZone}
          onOpenChange={route.onOpenChange}
          onDirtyChange={route.setFormDirty}
          onDone={(id) => route.leaveTo(`/branches/${id}`)}
        />
      ) : null}
      {route.creating && !createOnPhone ? (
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
