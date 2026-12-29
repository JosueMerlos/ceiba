import { Minus, Plus } from "lucide-react";
import type { Ref } from "react";
import { cn } from "../lib/cn";

interface DurationFieldProps {
  /** Minutes. */
  value: number;
  onChange(minutes: number): void;
  /** "45 min", "1 h 30 min": the app passes the formatter from its i18n package. */
  formatDuration(minutes: number): string;
  decreaseLabel: string;
  increaseLabel: string;
  presetsLabel: string;
  min?: number;
  max?: number;
  step?: number;
  presets?: readonly number[];
  /** Where the shortcuts go: in the same row when they fit, or always under the control. */
  presetsPlacement?: "beside" | "below";
  /** A shorter text for a shortcut where space is tight; its accessible name stays the full one. */
  formatPreset?(minutes: number): string;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

const DEFAULT_PRESETS = [15, 30, 45, 60, 90] as const;

/** Duration without typing minutes: −/+ by `step` and one-tap shortcuts. Never leaves [min, max]. */
function DurationField({
  value,
  onChange,
  formatDuration,
  decreaseLabel,
  increaseLabel,
  presetsLabel,
  min = 5,
  max = 480,
  step = 5,
  presets = DEFAULT_PRESETS,
  presetsPlacement = "beside",
  formatPreset,
  disabled,
  className,
  ref,
  "aria-invalid": ariaInvalid,
  ...aria
}: DurationFieldProps) {
  const change = (minutes: number) => {
    const next = Math.min(max, Math.max(min, minutes));
    if (next !== value) onChange(next);
  };
  const stepper =
    "grid size-10 place-items-center rounded-lg text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4";

  return (
    <div
      ref={ref}
      role="group"
      data-slot="duration-field"
      aria-invalid={ariaInvalid || undefined}
      data-presets={presetsPlacement}
      className={cn(
        "flex gap-3 max-sm:flex-col max-sm:gap-2",
        presetsPlacement === "below" ? "flex-col items-start gap-2" : "flex-wrap items-center",
        "max-sm:items-stretch",
        className,
      )}
      {...aria}
    >
      <div className="flex h-11 w-42 shrink-0 items-center rounded-[10px] border border-(--input-border) bg-card px-0.5 max-sm:w-full">
        <button
          type="button"
          className={stepper}
          aria-label={decreaseLabel}
          disabled={disabled || value <= min}
          onClick={() => change(value - step)}
        >
          <Minus aria-hidden="true" />
        </button>
        <output
          role="status"
          className="min-w-0 flex-1 text-center text-sm font-bold tabular-nums"
          aria-live="polite"
        >
          {formatDuration(value)}
        </output>
        <button
          type="button"
          className={stepper}
          aria-label={increaseLabel}
          disabled={disabled || value >= max}
          onClick={() => change(value + step)}
        >
          <Plus aria-hidden="true" />
        </button>
      </div>
      <div
        role="group"
        aria-label={presetsLabel}
        className="flex gap-1.5 max-sm:grid max-sm:grid-cols-5"
      >
        {presets
          .filter((minutes) => minutes >= min && minutes <= max)
          .map((minutes) => {
            const pressed = minutes === value;
            return (
              <button
                key={minutes}
                type="button"
                aria-pressed={pressed}
                aria-label={formatPreset ? formatDuration(minutes) : undefined}
                disabled={disabled}
                onClick={() => change(minutes)}
                className={cn(
                  "h-9 rounded-full border px-3 text-[0.8125rem] font-semibold whitespace-nowrap tabular-nums max-sm:px-0 transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50",
                  pressed
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )}
              >
                {(formatPreset ?? formatDuration)(minutes)}
              </button>
            );
          })}
      </div>
    </div>
  );
}

export { DurationField };
export type { DurationFieldProps };
