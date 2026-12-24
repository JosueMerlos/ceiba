import type { NewOrganization } from "@ceiba/api-client";

export const STEPS = ["organization", "company", "branch", "review"] as const;
export type Step = (typeof STEPS)[number];

export const BUSINESS_TYPES = [
  "dental",
  "barbershop",
  "salon",
  "spa",
  "veterinary",
  "other",
] as const;
export const CURRENCIES = ["NIO", "USD"] as const;
export const TIME_ZONES = ["America/Managua", "America/Costa_Rica", "America/Tegucigalpa"];
const PHONE_PREFIX = "+505";

export const EMPTY_DRAFT = {
  name: "",
  legal_name: "",
  companyName: "",
  slug: "",
  business_type: "dental",
  currency: "NIO",
  branchName: "",
  address: "",
  phone: "",
  time_zone: "America/Managua",
};
export type Draft = typeof EMPTY_DRAFT;
export type Errors = Partial<Record<keyof Draft, string>>;

/** The field the API names in a validation error, and the step that holds it. */
export const FIELD_OF: Record<string, { field: keyof Draft; step: Step }> = {
  name: { field: "name", step: "organization" },
  legal_name: { field: "legal_name", step: "organization" },
  slug: { field: "slug", step: "company" },
  business_type: { field: "business_type", step: "company" },
  currency: { field: "currency", step: "company" },
  address: { field: "address", step: "branch" },
  phone_e164: { field: "phone", step: "branch" },
  time_zone: { field: "time_zone", step: "branch" },
};

export function toBody(draft: Draft): NewOrganization {
  const phone = draft.phone.replace(/[\s-]/g, "");
  const legal = draft.legal_name.trim();
  const address = draft.address.trim();
  return {
    organization: { name: draft.name.trim(), ...(legal && { legal_name: legal }) },
    company: {
      name: draft.companyName.trim(),
      slug: draft.slug,
      business_type: draft.business_type,
      currency: draft.currency,
    },
    branch: {
      name: draft.branchName.trim(),
      ...(address && { address }),
      ...(phone && { phone_e164: phone.startsWith("+") ? phone : `${PHONE_PREFIX}${phone}` }),
      time_zone: draft.time_zone,
    },
  };
}
