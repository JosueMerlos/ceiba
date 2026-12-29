import { cn } from "@ceiba/ui";
import type { CatalogDetail } from "./catalog-record-detail";

/** A record's facts as tiles; the last one of an odd list takes the whole width. */
export function CatalogFacts({ details }: { details: readonly CatalogDetail[] }) {
  if (details.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-2.5">
      {details.map((detail, index) => (
        <div
          key={detail.label}
          className={cn(
            "min-w-0 rounded-[10px] bg-sidebar px-3 py-2.5",
            (detail.wide || (details.length % 2 === 1 && index === details.length - 1)) &&
              "col-span-2",
          )}
        >
          <dt className="text-xs text-muted-foreground">{detail.label}</dt>
          <dd className="mt-0.5 font-bold tabular-nums">{detail.value}</dd>
        </div>
      ))}
    </dl>
  );
}
