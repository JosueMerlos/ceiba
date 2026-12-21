import { useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ceiba/ui";
import type { Resource } from "../api/resources";
import { catalogStatusOf } from "../api/shared";

const BADGE = { active: "default", paused: "muted", archived: "outline" } as const;

interface ResourcesTableProps {
  resources: readonly Resource[];
  selectedId: string | null;
  /** Archiving and restoring need `appointments.resource.manage`; the caller decides. */
  canManage: boolean;
  onSelect(id: string): void;
  onArchive(resource: Resource): void;
  onRestore(resource: Resource): void;
}

export function ResourcesTable({
  resources,
  selectedId,
  canManage,
  onSelect,
  onArchive,
  onRestore,
}: ResourcesTableProps) {
  const { t } = useTranslation("appointments");
  return (
    <Table>
      <TableHeader>
        <TableRow className="border-b">
          <TableHead>{t("catalog.resources.columns.name")}</TableHead>
          <TableHead>{t("catalog.resources.columns.kind")}</TableHead>
          <TableHead>{t("catalog.resources.columns.status")}</TableHead>
          {canManage ? (
            <TableHead className="text-right">{t("catalog.resources.columns.actions")}</TableHead>
          ) : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {resources.map((resource) => (
          <TableRow
            key={resource.id}
            aria-current={resource.id === selectedId ? "true" : undefined}
            data-state={resource.id === selectedId ? "selected" : undefined}
          >
            <TableCell className="font-medium">
              <button
                type="button"
                aria-label={t("catalog.resources.selectLabel", { name: resource.name })}
                onClick={() => onSelect(resource.id)}
                className="rounded-sm text-left hover:underline focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
              >
                {resource.name}
              </button>
            </TableCell>
            <TableCell>{t(`catalog.resources.kinds.${resource.kind}`)}</TableCell>
            <TableCell>
              <Badge variant={BADGE[catalogStatusOf(resource)]}>
                {t(`catalog.resources.status.${catalogStatusOf(resource)}`)}
              </Badge>
            </TableCell>
            {canManage ? (
              <TableCell className="text-right">
                {resource.archived_at ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={t("catalog.resources.restoreLabel", { name: resource.name })}
                    onClick={() => onRestore(resource)}
                  >
                    {t("catalog.resources.restore")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={t("catalog.resources.archiveLabel", { name: resource.name })}
                    onClick={() => onArchive(resource)}
                  >
                    {t("catalog.resources.archive")}
                  </Button>
                )}
              </TableCell>
            ) : null}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
