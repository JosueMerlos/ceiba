import { useTranslation } from "@ceiba/i18n";
import { ToggleGroup, ToggleGroupItem } from "@ceiba/ui";
import { Rows2, Rows4, Search } from "lucide-react";
import type { useAgendaSearch } from "../lib/use-agenda-search";
import type { useStatusFilter } from "../lib/use-status-filter";
import { AgendaStatusChips } from "./agenda-status-chips";
import type { AgendaDensity } from "./agenda-view/types";

const DENSITY_ITEM =
  "h-7 w-[1.875rem] justify-center rounded-[calc(var(--button-radius)-2px)] border-0 bg-transparent p-0 text-muted-foreground data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs [&_svg]:size-4";

interface AgendaDayFiltersProps {
  filter: ReturnType<typeof useStatusFilter>;
  /** Null hides the search (the phone list does not fade cards, so a search there would do nothing). */
  search: Pick<ReturnType<typeof useAgendaSearch>, "query" | "setQuery"> | null;
  /** Null hides the density choice (a phone draws a list, where it means nothing). */
  density: AgendaDensity | null;
  onDensityChange(density: AgendaDensity): void;
}

/** The day's second row: the search, the status chips and, on a wide screen, the density. */
export function AgendaDayFilters({
  filter,
  search,
  density,
  onDensityChange,
}: AgendaDayFiltersProps) {
  const { t } = useTranslation("appointments");
  return (
    <div className="-mt-2 mb-3 flex flex-wrap items-center gap-2">
      {search ? (
        <label className="flex h-[2.125rem] w-60 max-w-full items-center gap-2 rounded-[0.625rem] border px-2.5 text-muted-foreground focus-within:ring-3 focus-within:ring-ring/30">
          <Search className="size-[0.9375rem] shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={search.query}
            onChange={(event) => search.setQuery(event.target.value)}
            placeholder={t("agenda.search")}
            aria-label={t("agenda.search")}
            className="min-w-0 flex-1 bg-transparent text-[0.8125rem] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      ) : null}
      <AgendaStatusChips
        counts={filter.counts}
        hidden={filter.hidden}
        onToggle={filter.toggle}
        onShowAll={filter.showAll}
        className="max-md:w-full max-md:flex-nowrap max-md:overflow-x-auto max-md:[scrollbar-width:none]"
      />
      {density ? (
        <ToggleGroup
          value={density}
          onValueChange={(value) => {
            if (value === "comfortable" || value === "compact") onDensityChange(value);
          }}
          aria-label={t("agenda.density.label")}
          className="ml-auto h-[2.125rem] flex-nowrap gap-0 rounded-[0.625rem] bg-sidebar p-[3px]"
        >
          <ToggleGroupItem
            value="comfortable"
            aria-label={t("agenda.density.comfortable")}
            title={t("agenda.density.comfortable")}
            className={DENSITY_ITEM}
          >
            <Rows2 aria-hidden="true" />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="compact"
            aria-label={t("agenda.density.compact")}
            title={t("agenda.density.compact")}
            className={DENSITY_ITEM}
          >
            <Rows4 aria-hidden="true" />
          </ToggleGroupItem>
        </ToggleGroup>
      ) : null}
    </div>
  );
}
