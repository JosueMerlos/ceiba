import { useTranslation } from "@ceiba/i18n";
import { CeibaMark, cn } from "@ceiba/ui";
import type { CSSProperties } from "react";

/** The mark, the name and the tag that tells this apart from the business panel. Made for a dark surface. */
export function Brand({ className }: { className?: string }) {
  const { t } = useTranslation("backoffice");
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      {/* The mark's trunk takes the text color, which is dark by default. */}
      <CeibaMark
        className="size-7.5 shrink-0"
        style={{ "--foreground": "var(--palette-kapok-0)" } as CSSProperties}
      />
      <span className="font-display text-[1.375rem] font-bold">{t("brand.name")}</span>
      <span className="rounded-full bg-highlight px-2.5 py-0.5 text-[0.8125rem] font-bold text-highlight-foreground">
        {t("brand.tag")}
      </span>
    </span>
  );
}
