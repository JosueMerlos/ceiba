import { useTranslation } from "@ceiba/i18n";
import { Button, Popover, PopoverAnchor, PopoverContent } from "@ceiba/ui";
import { BranchTimeField } from "../../../../platform/forms/branch-fields";
import type { SlotProblem } from "../../lib/schedule";
import type { PopoverDraft } from "./schedule-editor-state";

// Each time of the range and the label over it.
const EDGES = [
  ["start", "from"],
  ["end", "to"],
] as const;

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
        className="w-[260px] rounded-xl p-3"
        // Clicking elsewhere (even «Guardar horario») keeps what was typed: a usable range is applied, an invalid one
        // keeps the popover open with its error (opening another block or copying a day waits for it too). Escape,
        // «Quitar» and «Descartar» drop it.
        onInteractOutside={(event) => {
          if (problem) event.preventDefault();
          else onDone();
        }}
      >
        {popover ? (
          <div className="grid gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              {EDGES.map(([edge, labelKey]) => {
                const label = t(`catalog.schedule.popover.${labelKey}`);
                return (
                  <div key={edge} className="grid gap-1">
                    <span aria-hidden="true" className="text-xs text-muted-foreground">
                      {label}
                    </span>
                    <BranchTimeField
                      aria-label={label}
                      aria-invalid={problem ? true : undefined}
                      value={popover[edge]}
                      onChange={(clock) =>
                        onChange({ start: popover.start, end: popover.end, [edge]: clock })
                      }
                      className="h-9 w-full rounded-lg font-semibold tabular-nums"
                    />
                  </div>
                );
              })}
            </div>
            {problem ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {t(`catalog.schedule.errors.${problem}`)}
              </p>
            ) : null}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mr-auto h-8 text-[0.8125rem] font-semibold text-destructive hover:text-destructive"
                onClick={onRemove}
              >
                {t("catalog.schedule.removeSlot")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-[0.8125rem] font-semibold"
                disabled={problem !== null}
                onClick={onDone}
              >
                {t("catalog.schedule.popover.done")}
              </Button>
            </div>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
