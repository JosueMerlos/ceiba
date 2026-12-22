import { useTranslation } from "@ceiba/i18n";
import { Badge } from "@ceiba/ui";
import { catalogStatusOf, type CatalogEntity } from "../api/shared";

const VARIANT = { active: "default", paused: "muted", archived: "outline" } as const;

/** A catalog record's state in a table: Activo, Pausado or Archivado. */
export function CatalogStatusBadge({
  entity,
  record,
}: {
  entity: CatalogEntity;
  record: { archived_at: string | null; active: boolean };
}) {
  const { t } = useTranslation("appointments");
  const status = catalogStatusOf(record);
  return <Badge variant={VARIANT[status]}>{t(`catalog.${entity}.status.${status}`)}</Badge>;
}
