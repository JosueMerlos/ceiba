import { cn } from "@ceiba/ui";

/** A part of a whole as one stacked bar, with each side named and counted under it. */
export function ShareBar({
  share,
  parts,
}: {
  share: number;
  parts: [{ label: string; count: number }, { label: string; count: number; outlined?: boolean }];
}) {
  const [filled, rest] = parts;
  // With nothing to share out, neither side is painted: a full bar would read as all of one.
  const drawRest = !rest.outlined && filled.count + rest.count > 0;
  return (
    <>
      <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded bg-muted">
        <span className="bg-primary" style={{ width: `${share}%` }} />
        {drawRest ? <span className="flex-1 bg-primary/40" /> : null}
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        {[filled, rest].map((part, index) => (
          <span key={part.label} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "size-2.5 rounded-[3px]",
                index === 0
                  ? "bg-primary"
                  : "outlined" in part && part.outlined
                    ? "border border-input bg-muted"
                    : "bg-primary/40",
              )}
            />
            {part.label} <strong>{part.count}</strong>
          </span>
        ))}
      </div>
    </>
  );
}
