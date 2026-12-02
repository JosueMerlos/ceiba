import { formatNumber, formatZoneLabel, useTranslation } from "@ceiba/i18n";
import { Badge, Button } from "@ceiba/ui";
import { Lock, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { weekTotals, type SlotDraft } from "../../lib/schedule";

interface ScheduleHeaderProps {
  /** The page's breadcrumb and title; absent inside a modal, which already has its own. */
  heading?: ReactNode;
  /** The branch's IANA zone, shown as "Hora de Managua (UTC−6)". */
  timeZone?: string;
  drafts: readonly SlotDraft[];
  /** No way to edit: the week is only shown. */
  readOnly: boolean;
  editing: boolean;
  onEdit(): void;
}

const CHIP = "rounded-full bg-sidebar px-2.5 py-1";

/** Title, zone and what the week adds up to; on the right the way into editing it, or how to edit while editing. */
export function ScheduleHeader({
  heading,
  timeZone,
  drafts,
  readOnly,
  editing,
  onEdit,
}: ScheduleHeaderProps) {
  const { t } = useTranslation("appointments");
  const { days, minutes } = weekTotals(drafts);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="mr-auto grid gap-1.5">
        {heading}
        <div className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
          {timeZone ? (
            <span className={CHIP}>
              {t("catalog.schedule.zone", { zone: formatZoneLabel(timeZone, new Date()) })}
            </span>
          ) : null}
          <span className={CHIP}>
            {t("catalog.schedule.weekTotal", {
              count: days,
              hours: formatNumber(minutes / 60, { maximumFractionDigits: 1 }),
            })}
          </span>
          {readOnly ? (
            <Badge
              variant="outline"
              className="bg-transparent px-2.5 py-1 text-[0.8125rem] font-normal text-muted-foreground"
            >
              <Lock aria-hidden="true" />
              {t("catalog.schedule.readOnly")}
            </Badge>
          ) : null}
        </div>
      </div>
      {editing ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t("catalog.schedule.hintEdit")}</p>
      ) : null}
      {!readOnly && !editing ? (
        <Button
          type="button"
          variant="outline"
          className="h-[38px] rounded-[10px] px-4 font-semibold"
          onClick={onEdit}
        >
          <Pencil className="size-[15px]" aria-hidden="true" />
          {t("catalog.schedule.edit")}
        </Button>
      ) : null}
    </div>
  );
}
