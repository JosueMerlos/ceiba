import { initials } from "@ceiba/ui";
import {
  formatMinor,
  formatDuration,
  formatList,
  useTranslation,
  type TFunction,
} from "@ceiba/i18n";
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
} from "../api/catalog";
import { catalogStatusOf, useCatalogScope, type CatalogFilter } from "../api/shared";
import { useEveryProfessionalQuery } from "../api/professionals";
import { CatalogRecordDetail } from "../components/catalog-record-detail";
import { CatalogPageHeader } from "../components/catalog-header-actions";
import { ServiceDialog } from "../components/service-dialog";
import { ServiceVariationDialog } from "../components/service-variation-dialog";
import { ServicesTable } from "../components/services-table";
import { CatalogRowList } from "../components/catalog-row-list";
import { LeaveConfirm } from "../../../platform/ui/leave-confirm";
import { CatalogListLayout } from "../components/catalog-list-layout";
import { ArchiveConfirm } from "../components/archive-confirm";
import { isUnlisted, useCatalogStatusList } from "../lib/use-catalog-status-list";
import { ServiceOverrideSection } from "./service-override-section";

export function ServicesPage() {
  const { t } = useTranslation(["appointments", "common"]);
  const can = useCan();
  const canManage = can("appointments.service.manage");
  const canRead = can("appointments.service.read");
  const canReadProfessionals = can("appointments.professional.read");
  const { currency } = useCatalogScope();
  // Under "All branches" the page shows the company's base values: overrides need one branch.
  const { branch } = useContextBranch();

  const [filter, setFilter] = useState<CatalogFilter>("active");
  const services = useServicesQuery(filter);
  const { id: linkedId } = useParams();
  // A link to a service of another state (paused, archived) moves the list to that state, so its detail opens.
  const linked = useServiceQuery(linkedId, { enabled: isUnlisted(services, linkedId) });
  const list = services.data?.data;
  const catalog = useCatalogStatusList({
    entity: "services",
    filter,
    setFilter,
    list,
    linked: linked.data?.data,
    canManage,
    canEdit: canManage,
    archive: useArchiveService(),
    restore: useRestoreService(),
    nameOf: (service) => service.name,
  });
  const { route, selected, filterChips } = catalog;
  // Under "All branches" the table says which services vary per branch; the modal lists every branch.
  const allBranches = branch === null;
  const companyOverrides = useCompanyServiceOverridesQuery({ enabled: allBranches && canRead });
  const branches = useCompanyBranchesQuery();
  const [variation, setVariation] = useState<Service | null>(null);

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
        empty={catalog.empty}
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
                catalogStatusOf(item) === "active"
                  ? undefined
                  : t(`catalog.services.status.${catalogStatusOf(item)}`),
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
            onArchive={catalog.archiveRecord}
            onRestore={catalog.restoreRecord}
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

      {selected && !route.edited ? (
        <CatalogRecordDetail
          title={selected.name}
          subtitle={selected.category ?? t("catalog.services.detail.noCategory")}
          onClose={route.close}
          listTitle={t("catalog.services.title")}
          details={serviceDetails(selected, t)}
          actions={catalog.actionsFor(selected)}
          onReturnFocus={route.returnFocus}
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
        </CatalogRecordDetail>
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
      <ArchiveConfirm entity="services" {...catalog.archiveDialog} />
      <LeaveConfirm blocker={route.blocker} />
    </>
  );
}

/** Duration and price always; buffers only when there are some, and the status only when it is not the usual one. */
function serviceDetails(service: Service, t: TFunction<["appointments", "common"]>) {
  const status = catalogStatusOf(service);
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
