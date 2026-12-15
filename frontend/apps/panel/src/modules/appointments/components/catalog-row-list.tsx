import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import { ChevronRight, Plus, Search } from "lucide-react";
import { useState, type ReactNode } from "react";

export interface CatalogRow {
  id: string;
  name: string;
  /** One supporting line: category, duration and price; branches and services; kind. */
  meta: string;
  /** Only when the status is not the usual one (paused, archived). */
  badge?: string;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es");

/**
 * A catalog on a phone: a search box, the page's status filters, one row per record (avatar, name, supporting line,
 * status) and the floating "New" button for whoever may create. Tapping a row opens its full-screen detail.
 */
export function CatalogRowList({
  label,
  rows,
  searchLabel,
  noun,
  filters,
  avatar = "square",
  initialsOf,
  onSelect,
  newLabel,
  onNew,
}: {
  /** The list's accessible name: the page title. */
  label: string;
  rows: readonly CatalogRow[];
  searchLabel: string;
  /** The singular noun for "no {noun} matches". */
  noun: string;
  filters?: ReactNode;
  avatar?: "round" | "square";
  initialsOf(name: string): string;
  onSelect(id: string): void;
  /** Present only for whoever may create. */
  newLabel?: string;
  onNew?(): void;
}) {
  const { t } = useTranslation("appointments");
  const [query, setQuery] = useState("");
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = rows.filter((row) => words.every((word) => fold(row.name).includes(word)));

  return (
    <div className="grid gap-2.5 pb-24">
      <label className="flex h-11 items-center gap-2 rounded-[10px] border border-input px-3 focus-within:outline-2 focus-within:outline-ring">
        <Search className="size-[18px] text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={searchLabel}
          aria-label={searchLabel}
          className="min-w-0 flex-1 bg-transparent text-base outline-none"
        />
      </label>
      {filters}
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t("catalog.mobile.noMatches", { one: noun })}
        </p>
      ) : (
        <ul aria-label={label} className="flex flex-col">
          {shown.map((row) => (
            <li key={row.id} className="border-b border-muted">
              <button
                type="button"
                aria-label={t("catalog.mobile.open", { name: row.name })}
                onClick={() => onSelect(row.id)}
                className="flex min-h-[68px] w-full items-center gap-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-10 shrink-0 place-items-center text-[0.8125rem] font-bold",
                    avatar === "round"
                      ? "rounded-full bg-accent text-accent-foreground"
                      : "rounded-[10px] bg-sidebar text-muted-foreground",
                  )}
                >
                  {initialsOf(row.name)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold">{row.name}</span>
                  <span className="truncate text-[0.8125rem] text-muted-foreground">
                    {row.meta}
                  </span>
                </span>
                {row.badge ? (
                  <span className="rounded-full bg-sidebar px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                    {row.badge}
                  </span>
                ) : null}
                <ChevronRight
                  className="size-[18px] shrink-0 text-muted-foreground/70"
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {newLabel && onNew ? <CatalogFab label={newLabel} onClick={onNew} /> : null}
    </div>
  );
}

/** The phone's "New …" button, fixed at the bottom right over the list. */
export function CatalogFab({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button
      type="button"
      data-slot="catalog-fab"
      onClick={onClick}
      className="fixed right-4 bottom-5 z-30 flex h-14 items-center gap-2 rounded-2xl bg-primary pr-5 pl-4 font-bold text-primary-foreground shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Plus className="size-5" strokeWidth={2.4} aria-hidden="true" />
      {label}
    </button>
  );
}
