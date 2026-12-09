import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
} from "@ceiba/ui";
import { useId, useState } from "react";
import { WEEK_ORDER } from "../../lib/agenda-time";
import { useWeekdayLabels } from "../../lib/use-weekday-labels";

interface CopyDayDialogProps {
  /** The weekday being copied (Sunday is 0); `null` keeps the dialog closed. */
  source: number | null;
  onOpenChange(open: boolean): void;
  onCopy(targets: readonly number[]): void;
}

/** Copies one day's hours to the days picked: the target days end up with exactly the source's slots. */
export function CopyDayDialog({ source, onOpenChange, onCopy }: CopyDayDialogProps) {
  if (source === null) return null;
  return <CopyDayForm source={source} onOpenChange={onOpenChange} onCopy={onCopy} />;
}

function CopyDayForm({ source, onOpenChange, onCopy }: CopyDayDialogProps & { source: number }) {
  const { t } = useTranslation(["appointments", "common"]);
  const labels = useWeekdayLabels();
  const [targets, setTargets] = useState<number[]>([]);
  const id = useId();
  const sourceName = (labels[source] ?? "").toLocaleLowerCase("es");

  const toggle = (weekday: number, checked: boolean) =>
    setTargets((current) =>
      checked ? [...current, weekday] : current.filter((item) => item !== weekday),
    );

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("common:close")}>
        <DialogHeader>
          <DialogTitle>{t("catalog.schedule.copy.title", { day: sourceName })}</DialogTitle>
          <DialogDescription>
            {t("catalog.schedule.copy.description", { day: sourceName })}
          </DialogDescription>
        </DialogHeader>
        <div role="group" aria-label={t("catalog.schedule.copy.group")} className="grid gap-2">
          {WEEK_ORDER.filter((weekday) => weekday !== source).map((weekday) => {
            const checkboxId = `${id}-${weekday}`;
            return (
              <div key={weekday} className="flex items-center gap-2">
                <Checkbox
                  id={checkboxId}
                  checked={targets.includes(weekday)}
                  onCheckedChange={(checked) => toggle(weekday, checked === true)}
                />
                <Label htmlFor={checkboxId}>{labels[weekday] ?? ""}</Label>
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("common:cancel")}
          </Button>
          <Button type="button" disabled={targets.length === 0} onClick={() => onCopy(targets)}>
            {t("catalog.schedule.copy.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
