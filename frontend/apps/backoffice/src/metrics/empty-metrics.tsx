import { useTranslation } from "@ceiba/i18n";
import type { ReactNode } from "react";

export function EmptyMetrics({ action }: { action?: ReactNode }) {
  const { t } = useTranslation("metrics");
  return (
    <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed border-input px-6 py-10 text-center">
      <p className="font-bold">{t("empty.title")}</p>
      <p className="max-w-[52ch] text-muted-foreground">{t("empty.body")}</p>
      {action}
    </div>
  );
}
