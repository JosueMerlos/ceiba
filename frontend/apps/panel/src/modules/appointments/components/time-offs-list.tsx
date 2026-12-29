import { useTranslation } from "@ceiba/i18n";
import { Button, cn } from "@ceiba/ui";
import { Trash2 } from "lucide-react";
import { useSupportMode } from "../../../platform/support-mode";
import type { TimeOff } from "../api/shared";
import { timeOffLabel } from "../lib/time-off-label";
import { utcToLocalInput } from "../lib/zoned-time";

interface TimeOffsListProps {
  timeOffs: readonly TimeOff[];
  /** IANA zone the ranges are shown in: the branch's, not the browser's. */
  timeZone: string;
  /** Removing needs `appointments.time_off.manage`; the caller decides. */
  canManage: boolean;
  onDelete(timeOff: TimeOff): void;
  /** Lines of text for a record that is only read; otherwise a box of rows. */
  plain?: boolean;
}

export function TimeOffsList({
  timeOffs,
  timeZone,
  canManage,
  onDelete,
  plain = false,
}: TimeOffsListProps) {
  const { t } = useTranslation("appointments");
  const support = useSupportMode();
  if (timeOffs.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("catalog.timeOffs.empty")}</p>;
  }
  const today = utcToLocalInput(new Date().toISOString(), timeZone).slice(0, 10);
  return (
    <ul
      aria-label={t("catalog.timeOffs.listLabel")}
      className={plain ? "grid gap-2" : "divide-y divide-muted rounded-xl border"}
    >
      {timeOffs.map((timeOff) => {
        const when = timeOffLabel(timeOff, timeZone, today, t);
        const reason = support
          ? t("catalog.timeOffs.reasonHidden")
          : (timeOff.reason ?? (plain ? null : t("catalog.timeOffs.noReason")));
        return (
          <li
            key={timeOff.id}
            className={cn("flex items-center gap-3 text-sm", !plain && "py-2 pr-2 pl-3.5")}
          >
            <div className="grid min-w-0 flex-1 gap-0.5">
              <p className="font-semibold tabular-nums">{when}</p>
              {reason ? <p className="text-[0.8125rem] text-muted-foreground">{reason}</p> : null}
            </div>
            {canManage ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0"
                aria-label={t("catalog.timeOffs.removeLabel", { when })}
                onClick={() => onDelete(timeOff)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
