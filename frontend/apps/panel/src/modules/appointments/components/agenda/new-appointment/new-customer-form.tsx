import { isApiError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, Input, Label } from "@ceiba/ui";
import { useId, useState, type ComponentProps } from "react";
import { apiErrorMessages } from "../../../../../platform/forms/api-error-messages";
import { useCreateCustomer } from "../../../api/agenda-customers";
import type { PickedCustomer } from "../../../lib/use-new-appointment";
import { FormAlert } from "../../form-alert";

const FIELDS = ["full_name", "phone_e164"] as const;

/** Creates a customer with the least a call gives: a name and a phone. */
export function NewCustomerForm({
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
    onCreated({
      id: data.id,
      name: data.full_name,
      phone: data.phone_e164,
      // The API answers 201 also when it restores an archived customer, which keeps its old creation date.
      origin: data.created_at === data.updated_at ? "created" : "restored",
    });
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
