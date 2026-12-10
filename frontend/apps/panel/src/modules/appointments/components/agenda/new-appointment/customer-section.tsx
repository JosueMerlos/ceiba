import { formatDayMonth, useTranslation } from "@ceiba/i18n";
import { Button, LoadingState } from "@ceiba/ui";
import { Plus, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useCustomerStats } from "../../../../../platform/customers/api";
import { formatPhone } from "../../../../../platform/customers/lib";
import { useCan } from "../../../../../platform/permissions/can";
import { initials } from "../../../../../platform/shell/initials";
import { useCustomerSearch } from "../../../api/agenda-customers";
import { useAgendaPermissions } from "../../../lib/agenda-permissions";
import type { PickedCustomer } from "../../../lib/use-new-appointment";
import { NewCustomerForm } from "./new-customer-form";
import { SectionHeading } from "./section-heading";

const SEARCH_DELAY_MS = 250;

interface CustomerSectionProps {
  branchId: string;
  timeZone: string;
  value: PickedCustomer | null;
  /** The customer whose file opened the modal is still being read. */
  loading: boolean;
  onChange(customer: PickedCustomer | null): void;
}

/** Finds a customer by name or phone, or creates one on the spot, without leaving the booking. */
export function CustomerSection({
  branchId,
  timeZone,
  value,
  loading,
  onChange,
}: CustomerSectionProps) {
  const { t } = useTranslation("appointments");
  const headingId = useId();
  const [creating, setCreating] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const view = loading ? "loading" : value ? `card:${value.id}` : creating ? "form" : "search";
  const shownView = useRef(view);
  // The control that replaced another one takes the focus, or it would fall to the dialog; the first view keeps the
  // dialog's own initial focus.
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    body.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, [view]);

  function renderBody() {
    if (loading) return <LoadingState label={t("agenda.booking.customer.loading")} />;
    if (value) {
      return (
        <CustomerCard
          branchId={branchId}
          timeZone={timeZone}
          customer={value}
          onClear={() => onChange(null)}
        />
      );
    }
    if (creating) {
      return (
        <NewCustomerForm
          branchId={branchId}
          onBack={() => setCreating(false)}
          onCreated={(customer) => {
            setCreating(false);
            onChange(customer);
          }}
        />
      );
    }
    return (
      <CustomerSearch branchId={branchId} onPick={onChange} onCreate={() => setCreating(true)} />
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <SectionHeading id={headingId} number={1} done={!!value}>
        {t("agenda.booking.customer.title")}
      </SectionHeading>
      <div ref={body} className="contents">
        {renderBody()}
      </div>
    </section>
  );
}

function CustomerCard({
  branchId,
  timeZone,
  customer,
  onClear,
}: {
  branchId: string;
  timeZone: string;
  customer: PickedCustomer;
  onClear(): void;
}) {
  const { t } = useTranslation("appointments");
  const { readsBranch } = useAgendaPermissions();
  const isNew = customer.origin === "created";
  const known = customer.origin === "known";
  const stats = useCustomerStats(branchId, customer.id, readsBranch && known, {
    throwOnError: false,
  }).data?.data;
  const history = isNew
    ? [t("agenda.booking.customer.newMeta")]
    : !known || !stats
      ? []
      : stats.total === 0
        ? [t("agenda.booking.customer.noVisits")]
        : [
            t("agenda.booking.customer.visits", { count: stats.total }),
            ...(stats.last_visit_at
              ? [
                  t("agenda.booking.customer.lastVisit", {
                    date: formatDayMonth(stats.last_visit_at, timeZone),
                  }),
                ]
              : []),
          ];
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-primary/35 bg-accent/50 p-2.5 md:gap-3 md:px-3">
      <span
        aria-hidden="true"
        className="grid size-9 flex-none place-items-center rounded-full bg-accent text-xs font-bold text-accent-foreground md:size-[38px] md:text-sm"
      >
        {initials(customer.name)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 font-bold">
          <span className="min-w-0 break-words">{customer.name}</span>
          {isNew ? (
            <span className="rounded-full bg-override px-[7px] py-0.5 text-[0.6875rem] text-override-foreground">
              {t("agenda.booking.customer.new")}
            </span>
          ) : null}
        </span>
        <span className="text-xs text-muted-foreground md:text-[0.8125rem]">
          {[formatPhone(customer.phone), ...history].join(" · ")}
        </span>
      </span>
      <Button
        type="button"
        variant="outline"
        onClick={onClear}
        className="h-11 flex-none rounded-[10px] border-transparent bg-transparent px-2.5 font-semibold text-primary shadow-none md:h-8 md:rounded-lg md:border-border md:bg-card md:px-3 md:text-[0.8125rem] md:text-foreground"
      >
        {t("agenda.booking.customer.change")}
      </Button>
    </div>
  );
}

function CustomerSearch({
  branchId,
  onPick,
  onCreate,
}: {
  branchId: string;
  onPick(customer: PickedCustomer): void;
  onCreate(): void;
}) {
  const { t } = useTranslation("appointments");
  const can = useCan();
  const [term, setTerm] = useState("");
  const [searched, setSearched] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearched(term), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [term]);

  const results = useCustomerSearch(branchId, searched);
  const customers = results.data?.data ?? [];
  const canCreate = can("platform.customer.create");
  const message = results.isError
    ? t("agenda.booking.customer.failed")
    : results.isSuccess && customers.length === 0
      ? t("agenda.booking.customer.none")
      : null;

  return (
    <div className="flex flex-col gap-2.5 md:gap-1.5">
      <label className="flex h-[46px] items-center gap-2 rounded-xl border-[1.5px] border-input px-3 focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 md:h-[42px] md:rounded-[10px]">
        <Search aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
        <input
          type="search"
          value={term}
          autoComplete="off"
          aria-label={t("agenda.booking.customer.search")}
          placeholder={t("agenda.booking.customer.placeholder")}
          onChange={(event) => setTerm(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      </label>
      {customers.length > 0 || message || canCreate ? (
        <div className="flex flex-col overflow-hidden rounded-xl border md:p-1">
          {message ? (
            <p role="status" className="px-3 py-2.5 text-[0.8125rem] text-muted-foreground">
              {message}
            </p>
          ) : null}
          {customers.length > 0 ? (
            <ul aria-label={t("agenda.booking.customer.results")} className="flex flex-col">
              {customers.map((customer) => (
                <li key={customer.id} className="border-b border-muted md:border-0">
                  <button
                    type="button"
                    onClick={() =>
                      onPick({
                        id: customer.id,
                        name: customer.full_name,
                        phone: customer.phone_e164,
                        origin: "known",
                      })
                    }
                    className="flex min-h-14 w-full items-center gap-2.5 px-3 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:min-h-0 md:rounded-lg md:px-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="hidden size-[30px] flex-none place-items-center rounded-full bg-sidebar text-[0.6875rem] font-bold md:grid"
                    >
                      {initials(customer.full_name)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-2.5">
                      <span className="min-w-0 flex-1 truncate font-semibold">
                        {customer.full_name}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatPhone(customer.phone_e164)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {canCreate ? (
            <button
              type="button"
              onClick={onCreate}
              className="flex min-h-12 items-center gap-2 px-3 text-left font-semibold text-primary outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:min-h-0 md:gap-2.5 md:rounded-lg md:px-2.5 md:py-2"
            >
              <span className="grid flex-none place-items-center md:size-[30px] md:rounded-full md:border md:border-dashed md:border-primary/35">
                <Plus aria-hidden="true" className="size-4 md:size-3.5" />
              </span>
              {t("agenda.booking.customer.create")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
