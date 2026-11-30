import { formatCurrency, useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  badgeVariants,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from "@ceiba/ui";
import type { ReactNode } from "react";
import type { Service, VariationIndex } from "../api/catalog";

interface ServicesTableProps {
  services: readonly Service[];
  selectedId: string | null;
  /** Archive and restore need `appointments.service.manage`; the caller decides. */
  canManage: boolean;
  /** Under "All branches": the company's overrides, to tell which services vary per branch, and the way into them. */
  variations?: { byService: VariationIndex; onShow(service: Service): void };
  onSelect(id: string): void;
  onArchive(service: Service): void;
  onRestore(service: Service): void;
}

const statusOf = (service: Service) =>
  service.archived_at ? "archived" : service.active ? "active" : "paused";

const BADGE = { active: "default", paused: "muted", archived: "outline" } as const;

type VariedField = "duration_minutes" | "price_minor";

/** How many branches set their own value of this field for the service. */
const branchesWith = (
  variations: VariationIndex | undefined,
  serviceId: string,
  field: VariedField,
) => [...(variations?.get(serviceId)?.values() ?? [])].filter((item) => item[field] != null).length;

export function ServicesTable({
  services,
  selectedId,
  canManage,
  variations,
  onSelect,
  onArchive,
  onRestore,
}: ServicesTableProps) {
  const { t } = useTranslation("appointments");
  return (
    <Table>
      <TableHeader>
        <TableRow className="border-b">
          <TableHead>{t("catalog.services.columns.name")}</TableHead>
          <TableHead>{t("catalog.services.columns.duration")}</TableHead>
          <TableHead className="text-right">{t("catalog.services.columns.price")}</TableHead>
          <TableHead>{t("catalog.services.columns.status")}</TableHead>
          {canManage ? (
            <TableHead className="text-right">{t("catalog.services.columns.actions")}</TableHead>
          ) : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {services.map((service) => {
          const status = statusOf(service);
          const varied = (field: VariedField) =>
            branchesWith(variations?.byService, service.id, field);
          const show = () => variations?.onShow(service);
          return (
            <TableRow
              key={service.id}
              aria-current={service.id === selectedId ? "true" : undefined}
              data-state={service.id === selectedId ? "selected" : undefined}
            >
              <TableCell className="font-medium">
                <button
                  type="button"
                  aria-label={t("catalog.services.selectLabel", { name: service.name })}
                  onClick={() => onSelect(service.id)}
                  className="rounded-sm text-left hover:underline focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
                >
                  {service.name}
                </button>
                {service.category ? (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {service.category}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="tabular-nums">
                <VariedValue count={varied("duration_minutes")} onShow={show}>
                  {t("catalog.services.minutes", { count: service.duration_minutes })}
                </VariedValue>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <VariedValue count={varied("price_minor")} onShow={show} align="end">
                  {formatCurrency(service.price_minor / 100, service.currency)}
                </VariedValue>
              </TableCell>
              <TableCell>
                <Badge variant={BADGE[status]}>{t(`catalog.services.status.${status}`)}</Badge>
              </TableCell>
              {canManage ? (
                <TableCell className="text-right">
                  {status === "archived" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={t("catalog.services.restoreLabel", { name: service.name })}
                      onClick={() => onRestore(service)}
                    >
                      {t("catalog.services.restore")}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={t("catalog.services.archiveLabel", { name: service.name })}
                      onClick={() => onArchive(service)}
                    >
                      {t("catalog.services.archive")}
                    </Button>
                  )}
                </TableCell>
              ) : null}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** A company value and, when some branches set their own, the "varies in N branches" way into them. */
function VariedValue({
  count,
  onShow,
  align = "start",
  children,
}: {
  count: number;
  onShow(): void;
  align?: "start" | "end";
  children: ReactNode;
}) {
  const { t } = useTranslation("appointments");
  return (
    <span className={cn("flex flex-col gap-1", align === "end" ? "items-end" : "items-start")}>
      <span>{children}</span>
      {count > 0 ? (
        <button
          type="button"
          aria-haspopup="dialog"
          data-variant="override"
          onClick={onShow}
          className={cn(
            badgeVariants({ variant: "override" }),
            "hover:underline focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none",
          )}
        >
          {t("catalog.variation.varies", { count })}
        </button>
      ) : null}
    </span>
  );
}
