import { useTranslation } from "@ceiba/i18n";
import { Link } from "react-router";
import { useCustomerQuery } from "../../../../platform/customers/api";
import { formatPhone } from "../../../../platform/customers/lib";

/**
 * The customer's phone, as a fact of the appointment's detail. Mount it only for someone who may read the customer: the
 * request is the permission check's echo, and a refusal or a missing customer must not take the agenda down.
 */
export function AppointmentCustomerPhone({
  branchId,
  customerId,
}: {
  branchId: string;
  customerId: string;
}) {
  const { t } = useTranslation("appointments");
  const customer = useCustomerQuery(branchId, customerId, { throwOnError: false });
  let phone: string = t("agenda.detail.phoneLoading");
  if (customer.isError) phone = t("agenda.detail.phoneUnavailable");
  else if (customer.data) phone = formatPhone(customer.data.data.phone_e164);
  return (
    <>
      <dt className="text-muted-foreground">{t("agenda.detail.phone")}</dt>
      <dd aria-busy={customer.isPending} className="tabular-nums">
        {phone}
      </dd>
    </>
  );
}

export function CustomerFileLink({ customerId }: { customerId: string }) {
  const { t } = useTranslation("appointments");
  return (
    <Link
      to={`/customers/${customerId}`}
      className="self-start text-[0.8125rem] font-semibold text-primary underline-offset-4 hover:underline"
    >
      {t("agenda.detail.customerFile")}
    </Link>
  );
}
