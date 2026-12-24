import { useState } from "react";
import type { Grantable, RoleKey } from "./api";
import { destinationOf, placeKey, rolesOf } from "./place";

/** Role and place, offering only the pairs the viewer may give. */
export function useRoleChoice(grantable: Grantable[], initial?: { role: string; place: string }) {
  const roles = rolesOf(grantable);
  const [role, setRole] = useState<string>(
    initial && roles.includes(initial.role as RoleKey) ? initial.role : (roles[0] ?? ""),
  );
  const [chosen, setPlace] = useState(initial?.place ?? "");
  const places = grantable.filter((place) => place.role_keys.includes(role as RoleKey));
  const place = places.find((candidate) => placeKey(candidate) === chosen) ?? places[0];

  return {
    roles,
    role,
    setRole,
    places,
    place,
    setPlace,
    destination: place && destinationOf(role, place),
  };
}
