import { translator, useTranslation } from "@ceiba/i18n";
import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ceiba/ui";
import { useId, useState } from "react";
import type { Grantable, RoleKey } from "./api";
import { destinationOf, placeKey, placeName, rolesOf } from "./place";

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

export function RoleFields({ choice }: { choice: ReturnType<typeof useRoleChoice> }) {
  const { t } = useTranslation("team");
  const ids = { role: useId(), place: useId() };
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={ids.role}>{t("form.role")}</Label>
        <Select value={choice.role} onValueChange={choice.setRole}>
          <SelectTrigger id={ids.role}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choice.roles.map((role) => (
              <SelectItem key={role} value={role}>
                {translator(t)(`roles.${role}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">{t("form.roleHelp")}</p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={ids.place}>{t("form.place")}</Label>
        <Select value={choice.place ? placeKey(choice.place) : ""} onValueChange={choice.setPlace}>
          <SelectTrigger id={ids.place}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choice.places.map((place) => (
              <SelectItem key={placeKey(place)} value={placeKey(place)}>
                {placeName(place, t("wholeOrganization"))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}
