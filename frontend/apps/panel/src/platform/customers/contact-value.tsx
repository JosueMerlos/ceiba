import { lazy, Suspense } from "react";
import { useSupportMode } from "../support-mode";
import { formatPhone } from "./lib";

// Only support mode downloads it.
const RevealContact = lazy(() => import("./reveal-contact"));

/** A customer's phone or email as the viewer may see it. */
export function ContactValue({
  customerId,
  field,
  value,
}: {
  customerId: string;
  field: "phone_e164" | "email";
  value: string;
}) {
  const support = useSupportMode();
  const text = field === "phone_e164" ? formatPhone(value) : value;
  if (!support || !value) return text;

  return (
    <Suspense fallback={text}>
      <RevealContact
        grantId={support.grantId}
        customerId={customerId}
        field={field}
        masked={value}
      />
    </Suspense>
  );
}
