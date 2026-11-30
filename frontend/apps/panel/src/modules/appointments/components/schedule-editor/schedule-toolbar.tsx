import { formatNumber, useTranslation } from "@ceiba/i18n";
import { Badge, Button } from "@ceiba/ui";
import { weekTotals, type SlotDraft } from "../../lib/schedule";

interface ScheduleToolbarProps {
  drafts: readonly SlotDraft[];
  /** No way to edit: the week is only shown. */
  readOnly: boolean;
  editing: boolean;
  onEdit(): void;
}

/** What the week adds up to, and the way into editing it (or why there is none). */
export function ScheduleToolbar({ drafts, readOnly, editing, onEdit }: ScheduleToolbarProps) {
  const { t } = useTranslation("appointments");
  const { days, minutes } = weekTotals(drafts);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="muted">
        {t("catalog.schedule.weekTotal", {
          count: days,
          hours: formatNumber(minutes / 60, { maximumFractionDigits: 1 }),
        })}
      </Badge>
      {readOnly ? <Badge variant="outline">{t("catalog.schedule.readOnly")}</Badge> : null}
      {editing ? (
        <p className="text-sm text-muted-foreground">{t("catalog.schedule.hintEdit")}</p>
      ) : null}
      {!readOnly && !editing ? (
        <Button type="button" variant="outline" className="ml-auto" onClick={onEdit}>
          {t("catalog.schedule.edit")}
        </Button>
      ) : null}
    </div>
  );
}
