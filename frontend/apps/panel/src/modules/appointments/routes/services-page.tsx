import {
  formatMinor,
  formatDuration,
  formatList,
  useTranslation,
  type TFunction,
} from "@ceiba/i18n";
import { ToggleGroup, ToggleGroupItem, toast } from "@ceiba/ui";
import { useMemo, useState } from "react";
import { useParams } from "react-router";
import { useContextBranch } from "../../../platform/context/use-context-branch";
import { useCan } from "../../../platform/permissions/can";
import {
  useArchiveService,
  useCompanyBranchesQuery,
  useCompanyServiceOverridesQuery,
  useRestoreService,
  useServiceQuery,
  useServicesQuery,
  type Service,
  type ServiceFilter,
} from "../api/catalog";
import { useCatalogScope } from "../api/shared";
import { useEveryProfessionalQuery } from "../api/professionals";
import { CatalogDetailPanel, CatalogPanelAction } from "../components/catalog-detail-panel";
import { EmptyState } from "../../../platform/ui/empty-state";
import { CatalogPageHeader } from "../components/catalog-header-actions";
import { ServiceDialog } from "../components/service-dialog";
import { ServiceVariationDialog } from "../components/service-variation-dialog";
import { ServicesTable } from "../components/services-table";
import { CatalogRowList } from "../components/catalog-row-list";
import { LeaveConfirm } from "../../../platform/ui/leave-confirm";
import { useCatalogRoute } from "../lib/use-catalog-route";
import { initials } from "../../../platform/shell/initials";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { CatalogListLayout } from "../components/catalog-list-layout";
import { ServiceOverrideSection } from "./service-override-section";

const FILTERS: readonly ServiceFilter[] = ["active", "paused", "archived"];
// Archived services can only be restored, which is managing: whoever just reads has no use for that view.
const MANAGE_ONLY_FILTERS: readonly ServiceFilter[] = ["archived"];

const statusOf = (service: Service) =>
  service.archived_at ? "archived" : service.active ? "active" : "paused";

export function ServicesPage() {
  const { t } = useTranslation(["appointments", "common"]);
  const can = useCan();
  const canManage = can("appointments.service.manage");
  const canRead = can("appointments.service.read");
  const canReadProfessionals = can("appointments.professional.read");
  const { currency } = useCatalogScope();
  // Under "All branches" the page shows the company's base values: overrides need one branch.
  const { branch } = useContextBranch();

  const [filter, setFilter] = useState<ServiceFilter>("active");
  const services = useServicesQuery(filter);
  const archive = useArchiveService();
  const restore = useRestoreService();
  // Under "All branches" the table says which services vary per branch; the modal lists every branch.
  const allBranches = branch === null;
  const companyOverrides = useCompanyServiceOverridesQuery({ enabled: allBranches && canRead });
  const branches = useCompanyBranchesQuery();
  const [variation, setVariation] = useState<Service | null>(null);

  const list = services.data?.data;
  const compact = useCompactScreen();
  const { id: linkedId } = useParams();
  const listed = list?.find((item) => item.id === linkedId);
  const route = useCatalogRoute(list, {
    base: "/services",
    canCreate: canManage,
    // An archived service is only restored, never edited: not even through a link with ?form=edit.
    canEdit: canManage && listed?.archived_at == null,
  });
  const { selected } = route;
  // Only to name who provides the open service: asked once a service is open, and never by whoever cannot read
  // professionals. Every page, so a large team is not cut at the first one.
  const professionals = useEveryProfessionalQuery({
    enabled: canReadProfessionals && selected !== undefined,
  });
  const categories = useMemo(
    () =>
      [...new Set((list ?? []).flatMap((service) => service.category ?? []))].sort((a, b) =>
        a.localeCompare(b, "es"),
      ),
    [list],
  );

  const filters = FILTERS.filter((item) => canManage || !MANAGE_ONLY_FILTERS.includes(item));
  // A link to a service of another state (paused, archived) moves the list to that state, so its detail opens.
  const linked = useServiceQuery(linkedId, {
    enabled: services.isSuccess && listed === undefined,
  });
  const linkedStatus = linked.data ? statusOf(linked.data.data) : undefined;
  const linkedFilter = linkedStatus && filters.includes(linkedStatus) ? linkedStatus : undefined;
  // Adjusted during render, once per linked service: the person can still change the filter afterwards.
  const [followedLink, setFollowedLink] = useState<string | undefined>();
  if (linkedFilter && followedLink !== linkedId) {
    setFollowedLink(linkedId);
    setFilter(linkedFilter);
  }
  const archivedSelected = selected?.archived_at != null;
  // Paused professionals take no appointments, so they do not provide it. Under "All branches" there is no branch to
  // narrow to: everyone in the company who provides it counts.
  const providers = selected
    ? (professionals.data ?? [])
        .filter(
          (item) =>
            item.active &&
            item.service_ids.includes(selected.id) &&
            (branch === null || item.branch_ids.includes(branch.id)),
        )
        .map((item) => item.display_name)
    : [];

  const changeFilter = (next: string) => {
    setFilter(next as ServiceFilter);
    if (selected) route.close();
  };

  const archiveService = (service: Service) =>
    archive.mutate(service.id, { onSuccess: () => toast.success(t("catalog.services.archived")) });
  const restoreService = (service: Service) =>
    restore.mutate(service.id, { onSuccess: () => toast.success(t("catalog.services.restored")) });

  const filterChips = (
    <ToggleGroup
      value={filter}
      onValueChange={changeFilter}
      aria-label={t("catalog.services.filtersLabel")}
      className={compact ? "flex-nowrap overflow-x-auto" : "mb-4"}
    >
      {filters.map((item) => (
        <ToggleGroupItem key={item} value={item}>
          {t(`catalog.services.filters.${item}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  return (
    <>
      <CatalogListLayout
        detailOpen={selected !== undefined}
        header={
          <CatalogPageHeader
            title={t("catalog.services.title")}
            description={t("catalog.services.description")}
            canManage={canManage}
            canEdit={canManage}
            newLabel={t("catalog.services.new")}
            onNew={route.openNew}
          />
        }
        toolbar={filterChips}
        query={services}
        isEmpty={(result) => result.data.length === 0}
        empty={<ServicesEmpty filter={filter} canManage={canManage} onAdd={route.openNew} />}
        phone={(result) => (
          <CatalogRowList
            label={t("catalog.services.title")}
            rows={result.data.map((item) => ({
              id: item.id,
              name: item.name,
              meta: [
                item.category,
                formatDuration(item.duration_minutes),
                formatMinor(item.price_minor, item.currency),
              ]
                .filter(Boolean)
                .join(" · "),
              badge:
                statusOf(item) === "active"
                  ? undefined
                  : t(`catalog.services.status.${statusOf(item)}`),
            }))}
            searchLabel={t("catalog.services.search")}
            noun={t("catalog.services.one")}
            filters={filterChips}
            initialsOf={initials}
            onSelect={route.select}
            newLabel={canManage ? t("catalog.services.new") : undefined}
            onNew={route.openNew}
          />
        )}
        computer={(result) => (
          <ServicesTable
            services={result.data}
            selectedId={selected?.id ?? null}
            canManage={canManage}
            variations={
              allBranches && companyOverrides.data
                ? { byService: companyOverrides.data, onShow: setVariation }
                : undefined
            }
            onSelect={route.select}
            onArchive={archiveService}
            onRestore={restoreService}
          />
        )}
      />

      {allBranches ? (
        <ServiceVariationDialog
          service={variation}
          overrides={variation ? companyOverrides.data?.get(variation.id) : undefined}
          branches={branches.data?.data ?? []}
          onOpenChange={(open) => {
            if (!open) setVariation(null);
          }}
        />
      ) : null}

      {selected ? (
        <CatalogDetailPanel
          id="service-panel"
          title={selected.name}
          subtitle={selected.category ?? t("catalog.services.detail.noCategory")}
          onClose={route.close}
          listTitle={t("catalog.services.title")}
          details={serviceDetails(selected, t)}
          footer={
            !canManage ? undefined : archivedSelected ? (
              <CatalogPanelAction
                disabled={restore.isPending}
                onClick={() => restoreService(selected)}
              >
                {t("catalog.services.restore")}
              </CatalogPanelAction>
            ) : (
              <CatalogPanelAction onClick={() => route.openEdit(selected)}>
                {t("catalog.services.edit")}
              </CatalogPanelAction>
            )
          }
        >
          {providers.length > 0 ? (
            <p className="text-[0.8125rem] text-muted-foreground">
              {t("catalog.services.detail.servedBy", { names: formatList(providers) })}
            </p>
          ) : null}
          {!archivedSelected && branch && canRead ? (
            <div className="border-t pt-4">
              <ServiceOverrideSection service={selected} branch={branch} />
            </div>
          ) : null}
        </CatalogDetailPanel>
      ) : null}

      {canManage ? (
        <ServiceDialog
          open={route.creating || route.edited !== undefined}
          onOpenChange={route.onOpenChange}
          service={route.edited}
          currency={currency}
          categories={categories}
          onDirtyChange={route.setFormDirty}
        />
      ) : null}
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}

/** Duration and price always; buffers only when there are some, and the status only when it is not the usual one. */
function serviceDetails(service: Service, t: TFunction<["appointments", "common"]>) {
  const status = statusOf(service);
  return [
    {
      label: t("catalog.services.detail.duration"),
      value: formatDuration(service.duration_minutes),
    },
    {
      label: t("catalog.services.detail.price"),
      value: formatMinor(service.price_minor, service.currency),
    },
    ...(service.buffer_before_minutes > 0
      ? [
          {
            label: t("catalog.services.detail.bufferBefore"),
            value: formatDuration(service.buffer_before_minutes),
          },
        ]
      : []),
    ...(service.buffer_after_minutes > 0
      ? [
          {
            label: t("catalog.services.detail.bufferAfter"),
            value: formatDuration(service.buffer_after_minutes),
          },
        ]
      : []),
    ...(status === "active"
      ? []
      : [
          {
            label: t("catalog.services.detail.status"),
            value: t(`catalog.services.status.${status}`),
          },
        ]),
  ];
}

function ServicesEmpty({
  filter,
  canManage,
  onAdd,
}: {
  filter: ServiceFilter;
  canManage: boolean;
  onAdd(): void;
}) {
  const { t } = useTranslation("appointments");
  if (filter === "paused") {
    return (
      <EmptyState
        title={t("catalog.services.emptyPaused.title")}
        description={t("catalog.services.emptyPaused.description")}
      />
    );
  }
  if (filter === "archived") {
    return (
      <EmptyState
        title={t("catalog.services.emptyArchived.title")}
        description={t("catalog.services.emptyArchived.description")}
      />
    );
  }
  return (
    <EmptyState
      title={t("catalog.services.empty.title")}
      description={
        canManage
          ? t("catalog.services.empty.description")
          : t("catalog.services.empty.readOnlyDescription")
      }
      action={canManage ? { label: t("catalog.services.empty.action"), onClick: onAdd } : undefined}
    />
  );
}
