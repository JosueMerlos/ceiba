import { useTranslation } from "@ceiba/i18n";
import { RadioGroup, RadioGroupItem } from "@ceiba/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useContextSelection } from "../../../../platform/context/context-provider";
import { useMe } from "../../../../platform/me/me-provider";
import { periodLabel, type Summary, type SummaryUnit } from "../../lib/summary-format";
import { shiftPeriod, UNITS } from "../../lib/use-summary-period";

const STEP =
  "grid size-10 place-items-center rounded-[10px] border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/30 aria-disabled:cursor-not-allowed aria-disabled:text-[var(--palette-kapok-400)]";

/**
 * The branch pills, the same selector as the header's. Plain toggle buttons and not radios: arrow keys would choose, and
 * choosing a branch reloads the page.
 */
function BranchPills({
  branches,
  chosen,
}: {
  branches: Summary["scope"]["branches"];
  chosen: string;
}) {
  const { t } = useTranslation("appointments");
  const { switchContext } = useContextSelection();
  const { organization, company } = useMe().context;
  if (branches.length < 2 || !organization || !company) return null;

  const options = [
    { id: "", name: t("summary.filters.allBranches") },
    ...branches.filter((branch) => branch.active || branch.id === chosen),
  ];
  return (
    <div
      role="group"
      aria-label={t("summary.filters.branch")}
      className="flex max-w-full gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === chosen}
          onClick={() => {
            if (id === chosen) return;
            switchContext({
              organization_id: organization.id,
              company_id: company.id,
              ...(id ? { branch_id: id } : {}),
            });
          }}
          className="h-10 rounded-full border bg-card px-3.5 font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-inset aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function SummaryFilters({
  unit,
  summary,
  onUnit,
  onDate,
}: {
  unit: SummaryUnit;
  /** Missing while there is nothing to show (an error): only the period kind can be chosen. */
  summary: Summary | undefined;
  onUnit: (unit: SummaryUnit) => void;
  onDate: (date: string) => void;
}) {
  const { t } = useTranslation("appointments");
  const branchId = useMe().context.branch?.id ?? "";
  // While another kind of period loads, the one on screen is no base to step from.
  const switching = summary?.period.unit !== unit;
  const step = (steps: number) => {
    // From the period on screen, never from the address: clicking again while it loads asks for the same one.
    if (summary && !switching) onDate(shiftPeriod(summary.period.from, unit, steps));
  };
  const atCurrent = summary?.period.in_progress ?? false;

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {summary ? <BranchPills branches={summary.scope.branches} chosen={branchId} /> : null}
      <span className="flex-1" />
      <RadioGroup
        aria-label={t("summary.filters.period")}
        value={unit}
        onValueChange={(value) => onUnit(value as SummaryUnit)}
        className="gap-0 rounded-[10px] bg-[var(--palette-kapok-50)] p-[3px]"
      >
        {UNITS.map((each) => (
          <RadioGroupItem
            key={each}
            value={each}
            className="h-9 rounded-lg border-0 bg-transparent px-3.5 font-semibold text-muted-foreground data-[state=checked]:bg-card data-[state=checked]:text-foreground data-[state=checked]:shadow-sm"
          >
            {t(`summary.filters.${each}`)}
          </RadioGroupItem>
        ))}
      </RadioGroup>
      {summary ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={t("summary.filters.previous")}
            aria-disabled={switching}
            onClick={() => step(-1)}
            className={STEP}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <span className="min-w-[150px] text-center font-bold" aria-live="polite">
            {periodLabel(summary.period)}
          </span>
          <button
            type="button"
            aria-label={t("summary.filters.next")}
            aria-disabled={atCurrent || switching}
            onClick={() => {
              if (!atCurrent) step(1);
            }}
            className={STEP}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
