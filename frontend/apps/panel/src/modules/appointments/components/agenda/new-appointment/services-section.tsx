import { formatCurrency, formatDuration, useTranslation } from "@ceiba/i18n";
import { Button, cn, LoadingState, ToggleGroup, ToggleGroupItem } from "@ceiba/ui";
import { useId, useState } from "react";
import type { Service } from "../../../api/catalog";
import { MAX_SERVICES } from "../../../lib/use-new-appointment";
import { FormAlert } from "../../form-alert";
import { SectionHeading } from "./section-heading";

// No category can be empty text, so it never collides with a real one.
const ALL = "";

interface ServicesSectionProps {
  services: readonly Service[];
  loading: boolean;
  failed: boolean;
  /** The branch's own prices and durations could not be read, and the base ones may not be what applies here. */
  branchValuesUnknown: boolean;
  retryingBranchValues: boolean;
  onRetryBranchValues(): void;
  onRetry(): void;
  /** In the order they are done. */
  selected: readonly string[];
  onToggle(id: string): void;
}

export function ServicesSection({
  services,
  loading,
  failed,
  branchValuesUnknown,
  retryingBranchValues,
  onRetryBranchValues,
  onRetry,
  selected,
  onToggle,
}: ServicesSectionProps) {
  const { t } = useTranslation(["appointments", "common"]);
  const headingId = useId();
  const [category, setCategory] = useState(ALL);
  const categories = [...new Set(services.flatMap((item) => item.category ?? []))];
  // What is already chosen stays in sight under any filter: it can always be unmarked.
  const shown = services.filter(
    (item) => category === ALL || item.category === category || selected.includes(item.id),
  );

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:gap-2">
        <SectionHeading id={headingId} number={2} done={selected.length > 0}>
          {t("agenda.booking.services.title")}
        </SectionHeading>
        {categories.length > 0 ? (
          <ToggleGroup
            aria-label={t("agenda.booking.services.categories")}
            value={category}
            onValueChange={setCategory}
            className="-mx-4 flex-nowrap gap-1.5 overflow-x-auto px-4 py-1 md:m-0 md:flex-wrap md:gap-1 md:overflow-visible md:p-0"
          >
            {[ALL, ...categories].map((item) => (
              <ToggleGroupItem
                key={item}
                value={item}
                // The pill stays 40 px tall; the invisible edge completes a 44 px touch target.
                className="relative h-10 flex-none px-3.5 text-[0.8125rem] before:absolute before:-inset-y-0.5 before:inset-x-0 md:h-[30px] md:px-2.5 md:text-[0.78125rem]"
              >
                {item === ALL ? t("agenda.booking.services.all") : item}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : null}
      </div>
      {loading ? <LoadingState label={t("agenda.booking.services.title")} /> : null}
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <FormAlert>{t("agenda.booking.services.failed")}</FormAlert>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            {t("common:retry")}
          </Button>
        </div>
      ) : null}
      {!loading && !failed && services.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("agenda.booking.services.none")}
        </p>
      ) : null}
      {branchValuesUnknown && services.length > 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p role="status" className="text-[0.8125rem] text-muted-foreground">
            {t("agenda.booking.services.pricesFailed")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={retryingBranchValues}
            onClick={onRetryBranchValues}
          >
            {t("common:retry")}
          </Button>
        </div>
      ) : null}
      <div className="grid gap-1.5 md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
        {shown.map((item) => {
          const order = selected.indexOf(item.id) + 1;
          const on = order > 0;
          return (
            <button
              key={item.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={!on && selected.length >= MAX_SERVICES}
              onClick={() => onToggle(item.id)}
              className={cn(
                "flex min-w-0 items-center gap-2.5 rounded-[10px] border px-3 py-[9px] text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50",
                on ? "border-primary/35 bg-accent" : "bg-card hover:bg-muted/60",
              )}
            >
              <span
                className={cn(
                  "grid size-5 flex-none place-items-center rounded-md text-[0.6875rem] font-bold",
                  on
                    ? "bg-primary text-primary-foreground"
                    : "bg-card inset-ring-[1.5px] inset-ring-input",
                )}
              >
                {on ? order : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="text-sm font-semibold md:text-[0.8125rem]">{item.name}</span>
                {branchValuesUnknown ? null : (
                  <span className="text-xs text-muted-foreground">
                    {[
                      formatDuration(item.duration_minutes),
                      formatCurrency(item.price_minor / 100, item.currency),
                    ].join(" · ")}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p className="hidden text-xs text-muted-foreground md:block">
        {t("agenda.booking.services.order")}
      </p>
    </section>
  );
}
