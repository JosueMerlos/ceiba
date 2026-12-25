import type { PlatformMetricsWeek } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ceiba/ui";
import { decimal, NONE, shortDay } from "./format";

const COLUMNS = [
  "week",
  "finished",
  "absences",
  "created",
  "online",
  "reminded",
  "confirmed",
  "team",
] as const;

/** The same weeks as the charts, as numbers. */
export function WeeksTable({ weeks }: { weeks: PlatformMetricsWeek[] }) {
  const { t } = useTranslation("metrics");
  return (
    <div className="overflow-clip rounded-2xl border">
      <Table className="min-w-[820px] text-right tabular-nums">
        <TableHeader className="bg-muted/50">
          <TableRow>
            {COLUMNS.map((column, index) => (
              <TableHead key={column} className={index ? "py-2.5 text-right" : "py-2.5"}>
                {t(`table.${column}`)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {weeks.map((week) => (
            <TableRow key={week.from}>
              <TableHead scope="row" className="py-3 text-sm text-foreground">
                {shortDay(week.from)}
              </TableHead>
              <TableCell>{week.finished}</TableCell>
              <TableCell>
                {week.no_show_percent === null
                  ? NONE
                  : t("table.countAndShare", {
                      count: week.no_shows,
                      percent: week.no_show_percent,
                    })}
              </TableCell>
              <TableCell>{week.created}</TableCell>
              <TableCell>{week.online}</TableCell>
              <TableCell>{week.reminded}</TableCell>
              <TableCell>{week.confirmed}</TableCell>
              <TableCell>{decimal(week.team_per_day)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
