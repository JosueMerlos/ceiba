import { useTranslation } from "@ceiba/i18n";
import { CeibaMark, cn } from "@ceiba/ui";
import type { CSSProperties } from "react";

/** The mark, the name and the tag that tells this apart from the business panel. Made for a dark surface. */
export function Brand({ className, compact }: { className?: string; compact?: boolean }) {
  const { t } = useTranslation("backoffice");
  return (
    <span className={cn("flex items-center", compact ? "gap-1.5" : "gap-2.5", className)}>
      {/* The mark's trunk takes the text color, which is dark by default. */}
      <CeibaMark
        className={cn("shrink-0", compact ? "size-6" : "size-7.5")}
        style={{ "--foreground": "var(--palette-kapok-0)" } as CSSProperties}
      />
      <span className={cn("font-display font-bold", compact ? "text-lg" : "text-[1.375rem]")}>
        {t("brand.name")}
      </span>
      <span
        className={cn(
          "rounded-full bg-highlight py-0.5 font-bold text-highlight-foreground",
          compact ? "px-2 text-[0.6875rem]" : "px-2.5 text-[0.8125rem]",
        )}
      >
        {t("brand.tag")}
      </span>
    </span>
  );
}
