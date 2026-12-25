import { cn } from "@ceiba/ui";

export interface Bar {
  /** The week, as its axis label. */
  week: string;
  /** null: no data for that week, so no bar. */
  value: number | null;
  tip: string;
}

/**
 * One bar per week, with an optional dashed reference line. The picture is one image for screen readers: the
 * same numbers are in the table view.
 */
export function WeeklyBars({
  name,
  bars,
  max,
  reference,
  className,
}: {
  name: string;
  bars: Bar[];
  max: number;
  reference?: { value: number; label: string };
  className: string;
}) {
  const height = (value: number) => `${Math.round((value / (max || 1)) * 100)}%`;
  // Labels thin out so they never run into each other; the last week always keeps its own.
  const step = bars.length <= 6 ? 1 : Math.max(2, Math.ceil(bars.length / 8));

  return (
    <div
      role="img"
      aria-label={name}
      className={cn(
        "relative mb-[22px] flex items-end border-b",
        bars.length > 16 ? "gap-0.5" : "gap-1.5",
        className,
      )}
    >
      {bars.map((bar, index) => {
        const last = bars.length - 1 - index;
        return (
          <div
            key={bar.week}
            className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
          >
            <span
              className={cn(
                "pointer-events-none absolute z-10 hidden rounded-md bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background group-hover:block",
                index < bars.length / 3 ? "left-0" : last < bars.length / 3 ? "right-0" : "",
              )}
              style={{ bottom: `calc(${height(bar.value ?? 0)} + 6px)` }}
            >
              {bar.tip}
            </span>
            <span
              className="w-full max-w-7 rounded-t bg-primary group-hover:bg-accent-foreground"
              style={{ height: height(bar.value ?? 0) }}
            />
            {last % step === 0 ? (
              <span
                data-axis
                className="absolute -bottom-[21px] text-[11px] whitespace-nowrap text-muted-foreground"
              >
                {bar.week}
              </span>
            ) : null}
          </div>
        );
      })}
      {reference ? (
        <div
          className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-muted-foreground"
          style={{ bottom: height(reference.value) }}
        >
          <span className="absolute right-0 bottom-1 bg-card px-1 text-xs font-semibold text-muted-foreground">
            {reference.label}
          </span>
        </div>
      ) : null}
    </div>
  );
}
