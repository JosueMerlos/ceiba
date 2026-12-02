import { isApiError } from "@ceiba/api-client";
import { formatDayMonth, useTranslation } from "@ceiba/i18n";
import { Button, Input, Label, LoadingState } from "@ceiba/ui";
import { Plus, Search } from "lucide-react";
import { useEffect, useId, useState, type ComponentProps } from "react";
import { useCustomerStats } from "../../../../../platform/customers/api";
import { formatPhone } from "../../../../../platform/customers/lib";
import { apiErrorMessages } from "../../../../../platform/forms/api-error-messages";
import { useCan } from "../../../../../platform/permissions/can";
import { initials } from "../../../../../platform/shell/initials";
import { useCreateCustomer, useCustomerSearch } from "../../../api/agenda-customers";
import { useAgendaPermissions } from "../../../lib/agenda-permissions";
import type { PickedCustomer } from "../../../lib/use-new-appointment";
import { FormAlert } from "../../form-alert";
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
      {renderBody()}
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
  const stats = useCustomerStats(branchId, customer.id, readsBranch && !customer.isNew, {
    throwOnError: false,
  }).data?.data;
  const history = customer.isNew
    ? [t("agenda.booking.customer.newMeta")]
    : !stats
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
          {customer.isNew ? (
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
                        isNew: false,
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

const FIELDS = ["full_name", "phone_e164"] as const;

function NewCustomerForm({
  branchId,
  onBack,
  onCreated,
}: {
  branchId: string;
  onBack(): void;
  onCreated(customer: PickedCustomer): void;
}) {
  const { t } = useTranslation("appointments");
  const create = useCreateCustomer(branchId);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const complete = !!name.trim() && !!phone.trim();

  const invalid =
    isApiError(create.error) && create.error.status === 422 ? create.error.errors : [];
  const messageOf = (field: (typeof FIELDS)[number]) =>
    invalid.find((item) => item.field === field)?.message;
  const onFields = FIELDS.some((field) => messageOf(field));

  async function save() {
    if (!complete || create.isPending) return;
    const { data } = await create.mutateAsync({
      full_name: name.trim(),
      phone_e164: phone.trim(),
    });
    onCreated({ id: data.id, name: data.full_name, phone: data.phone_e164, isNew: true });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // The failure is shown below, from the mutation's state.
        void save().catch(() => {});
      }}
      className="flex flex-col gap-2.5 rounded-xl bg-sidebar/70 p-3 md:gap-3 md:p-3.5"
    >
      <div className="grid gap-2.5 md:grid-cols-2">
        <CustomerField
          label={t("agenda.booking.customer.name")}
          error={messageOf("full_name")}
          value={name}
          autoFocus
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
        <CustomerField
          label={t("agenda.booking.customer.phone")}
          error={messageOf("phone_e164")}
          type="tel"
          value={phone}
          autoComplete="off"
          onChange={(event) => setPhone(event.target.value)}
        />
      </div>
      {create.isError && !onFields ? (
        <FormAlert messages={apiErrorMessages(create.error, t)} />
      ) : null}
      <p className="hidden text-xs text-muted-foreground md:block">
        {t("agenda.booking.customer.later")}
      </p>
      <div className="flex flex-col gap-2.5 md:flex-row md:gap-2">
        <Button
          type="submit"
          loading={create.isPending}
          disabled={!complete}
          className="h-[46px] rounded-[10px] bg-foreground px-3.5 font-semibold text-background hover:bg-foreground/90 md:h-9"
        >
          {t("agenda.booking.customer.save")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={create.isPending}
          onClick={onBack}
          className="h-11 rounded-[10px] px-3 font-semibold text-muted-foreground md:h-9"
        >
          {t("agenda.booking.customer.back")}
        </Button>
      </div>
    </form>
  );
}

function CustomerField({
  label,
  error,
  ...props
}: { label: string; error: string | undefined } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-[0.8125rem] font-semibold">
        {label}
      </Label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="h-[46px] rounded-[10px] bg-card text-base md:h-10 md:text-sm"
        {...props}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
