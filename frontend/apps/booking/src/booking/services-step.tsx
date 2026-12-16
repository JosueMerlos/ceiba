import { formatDuration, useTranslation } from "@ceiba/i18n";
import type { BookingFlow } from "../flow/use-booking-flow";
import { money } from "../flow/format";
import { MAX_SERVICES } from "../flow/model";
import { ui } from "./ui";

export function ServicesStep({ flow, wide = false }: { flow: BookingFlow; wide?: boolean }) {
  const { t } = useTranslation("booking");
  const { state, services, page } = flow;
  const categories = [
    ...new Set(services.flatMap((service) => (service.category ? [service.category] : []))),
  ];
  const shown = services.filter(
    (service) => !state.category || service.category === state.category,
  );
  const chip = (selected: boolean) =>
    `h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${
      selected
        ? "border border-foreground bg-foreground text-background"
        : "border border-border bg-background text-muted-foreground"
    }`;

  return (
    <div className={`flex flex-col ${wide ? "gap-6" : "gap-3.5 px-4 pt-[18px] pb-5"}`}>
      <div className="flex flex-col gap-1">
        {!wide && <p className={`m-0 ${ui.hint}`}>{t("services.step")}</p>}
        <h1 className={wide ? ui.headingWide : ui.heading}>{t("services.title")}</h1>
        <p className={`m-0 text-muted-foreground ${wide ? "" : "text-sm"}`}>
          {t(flow.servicesFull ? "services.full" : "services.hint", { count: MAX_SERVICES })}
        </p>
      </div>
      {categories.length > 1 && (
        <div
          role="group"
          aria-label={t("services.categories")}
          className={
            wide ? "flex flex-wrap gap-2" : "booking-row -mx-4 flex gap-2 overflow-x-auto px-4"
          }
        >
          {[null, ...categories].map((category) => (
            <button
              key={category ?? "all"}
              type="button"
              aria-pressed={state.category === category}
              onClick={() => flow.pickCategory(category)}
              className={chip(state.category === category)}
            >
              {category ?? t("services.all")}
            </button>
          ))}
        </div>
      )}
      <ul
        className={`m-0 list-none p-0 ${wide ? "grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3" : "flex flex-col gap-2"}`}
      >
        {shown.map((service) => {
          const position = state.serviceIds.indexOf(service.id);
          const selected = position >= 0;
          return (
            <li key={service.id}>
              <button
                type="button"
                aria-pressed={selected}
                disabled={!selected && flow.servicesFull}
                onClick={() => flow.toggleService(service.id)}
                className={`flex w-full items-center gap-3 text-left text-foreground disabled:opacity-50 ${
                  wide
                    ? "min-h-[76px] rounded-[14px] px-4 py-3.5"
                    : "min-h-16 rounded-xl py-2.5 pr-3 pl-3.5"
                } ${selected ? ui.selected : ui.idle}`}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={`font-semibold ${wide ? "text-base" : ""}`}>{service.name}</span>
                  <span className={wide ? "text-sm text-muted-foreground" : ui.hint}>
                    {t("services.meta", {
                      duration: formatDuration(service.durationMinutes),
                      price: money(service.priceMinor, page.company.currency),
                    })}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`grid size-[30px] shrink-0 place-items-center rounded-full font-bold ${
                    selected
                      ? "bg-primary text-sm text-primary-foreground"
                      : "border-[1.5px] border-input text-lg text-muted-foreground"
                  }`}
                >
                  {selected ? position + 1 : "+"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
