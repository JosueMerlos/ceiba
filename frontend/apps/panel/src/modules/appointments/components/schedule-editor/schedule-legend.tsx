import { useTranslation } from "@ceiba/i18n";
import { Button } from "@ceiba/ui";

interface ScheduleLegendProps {
  editing: boolean;
  onCopyWeekdays(): void;
}

const SWATCH = "h-2.5 w-3.5 rounded-[3px]";

/** What the grid's marks mean; while editing, also the shortcut that copies Monday to the working week. */
export function ScheduleLegend({ editing, onCopyWeekdays }: ScheduleLegendProps) {
  const { t } = useTranslation("appointments");
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      <ul aria-label={t("catalog.schedule.legend.label")} className="flex flex-wrap gap-4">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`${SWATCH} border border-primary/35 bg-primary/15`} />
          {t("catalog.schedule.legend.open")}
        </li>
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`${SWATCH} border border-dashed border-border bg-[repeating-linear-gradient(135deg,var(--color-sidebar)_0_3px,var(--color-background)_3px_6px)]`}
          />
          {t("catalog.schedule.legend.closed")}
        </li>
        {editing ? (
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`${SWATCH} border-[1.5px] border-dashed border-primary`}
            />
            {t("catalog.schedule.legend.drag")}
          </li>
        ) : null}
      </ul>
      {editing ? (
        <Button
          type="button"
          variant="outline"
          className="ml-auto h-[30px] rounded-full px-2.5 text-[0.8125rem] font-semibold"
          onClick={onCopyWeekdays}
        >
          {t("catalog.schedule.copyWeekdays")}
        </Button>
      ) : null}
    </div>
  );
}
