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
import { Link } from "react-router";
import type { Branch } from "../api/catalog";

/** `null` while the schedule is unknown (loading, or the user cannot read it): no badge is better than a wrong one. */
export type BranchScheduleStatus = "configured" | "closed" | null;

export function BranchesTable({
  branches,
  scheduleStatuses,
  selectedId,
  onSelect,
}: {
  branches: readonly Branch[];
  /** One entry per branch, in the same order. */
  scheduleStatuses: readonly BranchScheduleStatus[];
  /** The branch whose card is open. */
  selectedId: string | null;
  onSelect(id: string): void;
}) {
  const { t } = useTranslation("appointments");
  return (
    <Table>
      <TableHeader>
        <TableRow className="border-b">
          <TableHead>{t("catalog.branches.columns.name")}</TableHead>
          <TableHead>{t("catalog.branches.columns.address")}</TableHead>
          <TableHead>{t("catalog.branches.columns.timeZone")}</TableHead>
          <TableHead>{t("catalog.branches.columns.schedule")}</TableHead>
          <TableHead className="text-right">
            <span className="sr-only">{t("catalog.branches.scheduleLink")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {branches.map((branch, index) => {
          const status = scheduleStatuses[index];
          return (
            <TableRow
              key={branch.id}
              aria-current={branch.id === selectedId ? "true" : undefined}
              data-state={branch.id === selectedId ? "selected" : undefined}
            >
              <TableCell className="font-medium">
                <button
                  type="button"
                  onClick={() => onSelect(branch.id)}
                  aria-label={t("catalog.branches.viewLabel", { name: branch.name })}
                  className="rounded-sm text-left hover:underline focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
                >
                  {branch.name}
                </button>
              </TableCell>
              <TableCell className="max-w-[320px] text-muted-foreground">
                {branch.address ? <span className="line-clamp-2">{branch.address}</span> : "—"}
              </TableCell>
              <TableCell className="text-muted-foreground">{branch.time_zone}</TableCell>
              <TableCell>
                {status ? (
                  <Badge variant={status === "closed" ? "muted" : undefined}>
                    {t(`catalog.branches.scheduleStatus.${status}`)}
                  </Badge>
                ) : null}
              </TableCell>
              <TableCell className="text-right">
                <Button asChild variant="outline" size="sm">
                  <Link
                    to={`/branches/${branch.id}/schedule`}
                    aria-label={t("catalog.branches.scheduleLinkLabel", { name: branch.name })}
                  >
                    {t("catalog.branches.scheduleLink")}
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
