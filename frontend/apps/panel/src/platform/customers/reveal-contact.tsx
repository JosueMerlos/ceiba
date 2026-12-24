import { unwrap, useApiClient } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button } from "@ceiba/ui";
import { useMutation } from "@tanstack/react-query";
import { formatPhone } from "./lib";

/**
 * A masked phone or email with its «Mostrar». Each reveal is audited, so it asks for that field alone, and the value
 * lives only here: leaving the screen masks it again.
 */
export default function RevealContact({
  grantId,
  customerId,
  field,
  masked,
}: {
  grantId: string;
  customerId: string;
  field: "phone_e164" | "email";
  masked: string;
}) {
  const { t } = useTranslation("customers");
  const client = useApiClient();
  const reveal = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/support/customers/{customer_id}/contact", {
          params: {
            path: { customer_id: customerId },
            // The client middleware puts the real CSRF token.
            header: { "X-Ceiba-Support-Grant": grantId, "X-CSRF-Token": "" },
          },
          body: { fields: [field] },
        }),
      ),
    gcTime: 0,
  });
  const value = reveal.data?.data[field];
  const shown = value ?? masked;

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="tabular-nums">{field === "phone_e164" ? formatPhone(shown) : shown}</span>
      {value ? null : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-1.5"
          loading={reveal.isPending}
          aria-label={t(field === "phone_e164" ? "support.revealPhone" : "support.revealEmail")}
          onClick={() => reveal.mutate()}
        >
          {t("support.reveal")}
        </Button>
      )}
      {reveal.isError ? (
        <span role="alert" className="text-destructive">
          {t("support.revealFailed")}
        </span>
      ) : null}
    </span>
  );
}
