import { formatCurrency, useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from "@ceiba/ui";
import type { Branch, Service, ServiceOverride } from "../api/catalog";

interface ServiceVariationDialogProps {
  /** The service whose per-branch values are shown; `null` keeps the dialog closed. */
  service: Service | null;
  /** Company-wide overrides: the caller fetches them only under "All branches". */
  overrides: readonly ServiceOverride[];
  branches: readonly Branch[];
  onOpenChange(open: boolean): void;
}

/**
 * The company's service seen branch by branch: what each branch charges and how long it takes, with the branch's own
 * value standing out and the company's base struck through beside it. Read-only: overrides are edited in the service of
 * each branch, as before.
 */
export function ServiceVariationDialog({
  service,
  overrides,
  branches,
  onOpenChange,
}: ServiceVariationDialogProps) {
  const { t } = useTranslation(["appointments", "common"]);
  if (!service) return null;

  const duration = (minutes: number) => t("catalog.services.minutes", { count: minutes });
  const price = (minor: number) => formatCurrency(minor / 100, service.currency);

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("common:close")} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("catalog.variation.title", { name: service.name })}</DialogTitle>
          <DialogDescription>
            {t("catalog.variation.base", {
              value: `${duration(service.duration_minutes)} · ${price(service.price_minor)}`,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto">
          <Table className="min-w-0">
            <TableHeader>
              <TableRow className="border-b">
                <TableHead>{t("catalog.variation.columns.branch")}</TableHead>
                <TableHead>{t("catalog.variation.columns.duration")}</TableHead>
                <TableHead className="text-right">{t("catalog.variation.columns.price")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {branches.map((branch) => {
                const override = overrides.find(
                  (item) => item.service_id === service.id && item.branch_id === branch.id,
                );
                return (
                  <TableRow key={branch.id}>
                    <TableCell className="font-semibold">{branch.name}</TableCell>
                    <TableCell>
                      <Value
                        own={override?.duration_minutes != null}
                        value={duration(override?.duration_minutes ?? service.duration_minutes)}
                        base={duration(service.duration_minutes)}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Value
                        own={override?.price_minor != null}
                        value={price(override?.price_minor ?? service.price_minor)}
                        base={price(service.price_minor)}
                        align="end"
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <DialogFooter className="items-center gap-3 sm:justify-between">
          <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            <Badge variant="muted">{t("catalog.variation.own")}</Badge>
            {t("catalog.variation.ownNote")}
          </span>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t("catalog.variation.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A branch's value: when it has its own, the value stands out and the company's base follows struck through. Duration
 * reads left to right (own, then base); price reads base, then own, because it is right aligned.
 */
function Value({
  own,
  value,
  base,
  align = "start",
}: {
  own: boolean;
  value: string;
  base: string;
  align?: "start" | "end";
}) {
  const struck = <span className="text-xs text-muted-foreground line-through">{base}</span>;
  const current = (
    <span
      className={cn(
        own && "rounded-full bg-[var(--appointment-pending-bg)] px-2 py-0.5 font-semibold",
        own && "text-[var(--appointment-pending-fg)]",
        !own && "text-muted-foreground",
      )}
    >
      {value}
    </span>
  );

  return (
    <span
      className={cn(
        "flex flex-wrap items-center gap-2",
        align === "end" ? "justify-end" : "justify-start",
      )}
    >
      {own && align === "end" ? struck : null}
      {current}
      {own && align === "start" ? struck : null}
    </span>
  );
}
