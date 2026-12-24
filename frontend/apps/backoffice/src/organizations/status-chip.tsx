import { useTranslation } from "@ceiba/i18n";
import { Badge } from "@ceiba/ui";

export function StatusChip({ status }: { status: string }) {
  const { t } = useTranslation("backoffice");
  const suspended = status === "suspended";
  return (
    <Badge variant={suspended ? "destructive" : "default"}>
      {t(suspended ? "organizations.suspended" : "organizations.active")}
    </Badge>
  );
}
