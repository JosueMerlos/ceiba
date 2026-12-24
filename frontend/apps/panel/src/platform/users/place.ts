import type { Grantable } from "./api";

export const placeKey = (place: { company_id: string | null; branch_id: string | null }) =>
  `${place.company_id ?? ""}:${place.branch_id ?? ""}`;

export const placeName = (
  place: { company_name: string | null; branch_name: string | null },
  wholeOrganization: string,
) => [place.company_name, place.branch_name].filter(Boolean).join(", ") || wholeOrganization;

export const rolesOf = (grantable: Grantable[]) => [
  ...new Set(grantable.flatMap((place) => place.role_keys)),
];

export const destinationOf = (role_key: string, place: Grantable) => ({
  role_key,
  ...(place.company_id ? { company_id: place.company_id } : {}),
  ...(place.branch_id ? { branch_id: place.branch_id } : {}),
});
