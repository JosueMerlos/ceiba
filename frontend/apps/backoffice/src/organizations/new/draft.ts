import type { NewOrganization } from "@ceiba/api-client";
import { parsePercent } from "../baseline";

export const STEPS = ["organization", "company", "branch", "owner", "review"] as const;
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
  baseline: "",
  companyName: "",
  slug: "",
  business_type: "dental",
  currency: "NIO",
  branchName: "",
  address: "",
  phone: "",
  time_zone: "America/Managua",
  ownerName: "",
  ownerEmail: "",
};
export type Draft = typeof EMPTY_DRAFT;
export type Errors = Partial<Record<keyof Draft, string>>;

/** The field the API names in a validation error (the branch's carry no section), and the step that holds it. */
export const FIELD_OF: Record<string, { field: keyof Draft; step: Step }> = {
  "organization.name": { field: "name", step: "organization" },
  "organization.legal_name": { field: "legal_name", step: "organization" },
  "organization.baseline_no_show_percent": { field: "baseline", step: "organization" },
  "company.name": { field: "companyName", step: "company" },
  "company.slug": { field: "slug", step: "company" },
  "company.business_type": { field: "business_type", step: "company" },
  "company.currency": { field: "currency", step: "company" },
  name: { field: "branchName", step: "branch" },
  address: { field: "address", step: "branch" },
  phone_e164: { field: "phone", step: "branch" },
  time_zone: { field: "time_zone", step: "branch" },
  full_name: { field: "ownerName", step: "owner" },
  email: { field: "ownerEmail", step: "owner" },
};

export const REQUIRED: Record<Step, (keyof Draft)[]> = {
  organization: ["name"],
  company: ["companyName", "slug"],
  branch: ["branchName"],
  owner: ["ownerName", "ownerEmail"],
  review: [],
};

export function toBody(draft: Draft): NewOrganization {
  const phone = draft.phone.replace(/[\s-]/g, "");
  const legal = draft.legal_name.trim();
  const address = draft.address.trim();
  const baseline = parsePercent(draft.baseline);
  return {
    organization: {
      name: draft.name.trim(),
      ...(legal && { legal_name: legal }),
      ...(baseline !== null && { baseline_no_show_percent: baseline }),
    },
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
    owner: { full_name: draft.ownerName.trim(), email: draft.ownerEmail.trim() },
  };
}
