import { useTranslation } from "@ceiba/i18n";
import { cn, RadioGroup, RadioGroupItem } from "@ceiba/ui";
import { useId } from "react";
import { initials } from "../../../../../platform/shell/initials";
import type { AgendaProfessional } from "../../../api/agenda";
import type { Service } from "../../../api/catalog";
import {
  ANYONE,
  missingService,
  type ProfessionalChoice,
} from "../../../lib/new-appointment-model";
import { SectionHeading } from "./section-heading";

interface ProfessionalSectionProps {
  professionals: readonly AgendaProfessional[];
  services: readonly Service[];
  serviceIds: readonly string[];
  value: ProfessionalChoice;
  onChange(choice: ProfessionalChoice): void;
}

export function ProfessionalSection({
  professionals,
  services,
  serviceIds,
  value,
  onChange,
}: ProfessionalSectionProps) {
  const { t } = useTranslation("appointments");
  const headingId = useId();
  const options = professionals.map((person) => ({
    person,
    missing: missingService(person, serviceIds),
  }));
  const capable = options.filter(({ missing }) => missing === null).length;
  const nameOf = (serviceId: string) =>
    (
      services.find((item) => item.id === serviceId)?.name ?? t("agenda.serviceFallback")
    ).toLocaleLowerCase();

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <SectionHeading id={headingId} number={3} done={value !== ANYONE || serviceIds.length > 0}>
        {t("agenda.booking.professional.title")}
      </SectionHeading>
      <RadioGroup
        aria-labelledby={headingId}
        value={value}
        onValueChange={onChange}
        className="-mx-4 overflow-x-auto px-4 py-1 md:m-0 md:flex-wrap md:overflow-visible md:p-0"
      >
        <ProfessionalPill
          value={ANYONE}
          avatar="★"
          name={t("agenda.booking.professional.anyone")}
          meta={
            serviceIds.length > 0
              ? t("agenda.booking.professional.capable", { count: capable })
              : t("agenda.booking.professional.fewest")
          }
          title={t("agenda.booking.professional.anyoneHint")}
        />
        {options.map(({ person, missing }) => (
          <ProfessionalPill
            key={person.id}
            value={person.id}
            avatar={initials(person.display_name)}
            name={person.display_name}
            disabled={missing !== null}
            meta={
              missing === null
                ? t("agenda.booking.professional.available")
                : t("agenda.booking.professional.cannot", { service: nameOf(missing) })
            }
          />
        ))}
      </RadioGroup>
    </section>
  );
}

function ProfessionalPill({
  value,
  avatar,
  name,
  meta,
  title,
  disabled = false,
}: {
  value: string;
  avatar: string;
  name: string;
  meta: string;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <RadioGroupItem
      value={value}
      title={title}
      disabled={disabled}
      className="group flex h-[52px] flex-none items-center gap-2 rounded-full pr-3.5 pl-2 text-left disabled:opacity-45 data-[state=checked]:inset-ring-[0.5px] data-[state=checked]:inset-ring-primary md:h-12 md:pr-3 md:pl-1.5"
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid size-[34px] flex-none place-items-center rounded-full text-[0.6875rem] font-bold",
          value === ANYONE
            ? "border border-dashed border-primary bg-card text-primary"
            : "bg-sidebar group-data-[state=checked]:bg-primary group-data-[state=checked]:text-primary-foreground",
        )}
      >
        {avatar}
      </span>
      <span className="flex flex-col leading-tight whitespace-nowrap">
        <span className="text-[0.8125rem] font-semibold">{name}</span>
        <span className="text-[0.71875rem] text-muted-foreground">{meta}</span>
      </span>
    </RadioGroupItem>
  );
}
