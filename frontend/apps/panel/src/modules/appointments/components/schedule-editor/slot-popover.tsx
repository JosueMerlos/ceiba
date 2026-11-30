import { useTranslation } from "@ceiba/i18n";
import { Button, Popover, PopoverAnchor, PopoverContent } from "@ceiba/ui";
import { BranchTimeRangeField } from "../../../../platform/forms/branch-fields";
import type { SlotProblem } from "../../lib/schedule";
import type { PopoverDraft } from "./schedule-editor-state";

interface SlotPopoverProps {
  popover: PopoverDraft | null;
  problem: SlotProblem | null;
  onChange(range: { start: string; end: string }): void;
  onDone(): void;
  onRemove(): void;
  onClose(): void;
}

/** Desde/Hasta/Quitar of one block, anchored where the block is drawn: the way to edit it without dragging. */
export function SlotPopover({
  popover,
  problem,
  onChange,
  onDone,
  onRemove,
  onClose,
}: SlotPopoverProps) {
  const { t } = useTranslation("appointments");
  const anchor = popover?.anchor;
  return (
    <Popover
      open={popover !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <PopoverAnchor
        virtualRef={anchor ? { current: { getBoundingClientRect: () => anchor } } : undefined}
      />
      <PopoverContent
        aria-label={t("catalog.schedule.popover.title")}
        align="start"
        // Clicking elsewhere (even «Guardar horario») keeps what was typed: a usable range is applied, an invalid one
        // keeps the popover open with its error (opening another block or copying a day waits for it too). Escape,
        // «Quitar» and «Descartar» drop it.
        onInteractOutside={(event) => {
          if (problem) event.preventDefault();
          else onDone();
        }}
      >
        {popover ? (
          <div className="grid gap-3">
            <p className="text-sm font-semibold">{t("catalog.schedule.popover.title")}</p>
            <BranchTimeRangeField
              value={{ start: popover.start, end: popover.end }}
              onChange={onChange}
              startLabel={t("catalog.schedule.popover.from")}
              endLabel={t("catalog.schedule.popover.to")}
              aria-invalid={problem ? true : undefined}
              fieldClassName="w-28"
            />
            {problem ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {t(`catalog.schedule.errors.${problem}`)}
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
                {t("catalog.schedule.removeSlot")}
              </Button>
              <Button type="button" size="sm" disabled={problem !== null} onClick={onDone}>
                {t("catalog.schedule.popover.done")}
              </Button>
            </div>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
