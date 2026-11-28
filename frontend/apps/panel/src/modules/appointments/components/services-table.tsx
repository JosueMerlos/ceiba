import { formatCurrency, useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ceiba/ui";
import type { Service, ServiceOverride } from "../api/catalog";

interface ServicesTableProps {
  services: readonly Service[];
  selectedId: string | null;
  /** Archive and restore need `appointments.service.manage`; the caller decides. */
  canManage: boolean;
  /** Company-wide overrides: under "All branches" they tell which services vary per branch. */
  overrides?: readonly ServiceOverride[];
  onShowVariations?(service: Service): void;
  onSelect(id: string): void;
  onArchive(service: Service): void;
  onRestore(service: Service): void;
}

const statusOf = (service: Service) =>
  service.archived_at ? "archived" : service.active ? "active" : "paused";

const BADGE = { active: "default", paused: "muted", archived: "outline" } as const;

/** How many branches set their own value for this service: the label counts them, column by column. */
const FIELD = { duration: "duration_minutes", price: "price_minor" } as const;
const branchesWith = (
  overrides: readonly ServiceOverride[] | undefined,
  serviceId: string,
  field: (typeof FIELD)[keyof typeof FIELD],
) =>
  (overrides ?? []).filter((item) => item.service_id === serviceId && item[field] != null).length;

export function ServicesTable({
  services,
  selectedId,
  canManage,
  overrides,
  onShowVariations,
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
          const durationVariations = branchesWith(overrides, service.id, FIELD.duration);
          const priceVariations = branchesWith(overrides, service.id, FIELD.price);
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
                <span className="flex flex-col items-start gap-1">
                  <span>{t("catalog.services.minutes", { count: service.duration_minutes })}</span>
                  {onShowVariations && durationVariations > 0 ? (
                    <VariationTag
                      count={durationVariations}
                      onClick={() => onShowVariations(service)}
                    />
                  ) : null}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <span className="flex flex-col items-end gap-1">
                  <span>{formatCurrency(service.price_minor / 100, service.currency)}</span>
                  {onShowVariations && priceVariations > 0 ? (
                    <VariationTag
                      count={priceVariations}
                      onClick={() => onShowVariations(service)}
                    />
                  ) : null}
                </span>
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

/** "varía en 2 sucursales": the way into the per-branch table, only where a branch sets its own value. */
function VariationTag({ count, onClick }: { count: number; onClick(): void }) {
  const { t } = useTranslation("appointments");
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="rounded-full bg-[var(--appointment-pending-bg)] px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-[var(--appointment-pending-fg)] hover:underline focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
    >
      {t(count === 1 ? "catalog.variation.variesOne" : "catalog.variation.variesOther", { count })}
    </button>
  );
}
