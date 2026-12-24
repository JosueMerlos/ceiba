import { translator, useTranslation } from "@ceiba/i18n";
import {
  Label,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ceiba/ui";
import { useId } from "react";
import { placeKey, placeName } from "./place";
import type { useRoleChoice } from "./role-choice";

/** Each role as a card that says what it can do, and the place only when the role has one to pick. */
export function RoleFields({ choice }: { choice: ReturnType<typeof useRoleChoice> }) {
  const { t } = useTranslation("team");
  const ids = { role: useId(), place: useId() };
  const wholeOrganization = choice.places.every((place) => !place.company_id && !place.branch_id);
  const byCompany = choice.places.every((place) => !place.branch_id);

  return (
    <>
      <div className="grid gap-2">
        <span id={ids.role} className="text-sm font-semibold">
          {t("form.role")}
        </span>
        <p className="text-[0.8125rem] text-muted-foreground">{t("form.roleHelp")}</p>
        <RadioGroup
          aria-labelledby={ids.role}
          value={choice.role}
          onValueChange={choice.setRole}
          className="grid gap-1.5"
        >
          {choice.roles.map((role) => (
            <RadioGroupItem
              key={role}
              value={role}
              className="group flex min-h-14 items-center gap-3 rounded-xl px-3 py-2.5 text-left data-[state=checked]:ring-1 data-[state=checked]:ring-primary data-[state=checked]:text-foreground"
            >
              <span
                aria-hidden="true"
                className="size-4.5 shrink-0 rounded-full border-2 border-muted-foreground group-data-[state=checked]:border-6 group-data-[state=checked]:border-primary"
              />
              <span className="grid gap-0.5">
                <span className="font-bold">{translator(t)(`roles.${role}`)}</span>
                <span className="text-[0.8125rem] text-muted-foreground">
                  {translator(t)(`roleDescriptions.${role}`)}
                </span>
              </span>
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </div>
      {wholeOrganization ? null : (
        <div className="grid gap-1.5">
          <Label htmlFor={ids.place}>{t(byCompany ? "form.company" : "form.branch")}</Label>
          <Select
            value={choice.place ? placeKey(choice.place) : ""}
            onValueChange={choice.setPlace}
          >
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
      )}
    </>
  );
}
