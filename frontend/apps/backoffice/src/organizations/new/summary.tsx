import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import type { Draft } from "./draft";

/** What will exist when the operator creates it; what has not been filled in yet is dimmed. */
export function Summary({ draft, reached }: { draft: Draft; reached: number }) {
  const { t } = useTranslation("backoffice");
  const currency = t(`organization.currency.${draft.currency as "NIO" | "USD"}`);
  const rows = [
    { key: "organization", label: t("signUp.stepNames.organization"), value: draft.name, at: 0 },
    {
      key: "company",
      label: t("signUp.stepNames.company"),
      value: draft.slug ? `ceiba.app/c/${draft.slug}, ${currency}` : draft.companyName,
      at: 1,
    },
    { key: "branch", label: t("signUp.stepNames.branch"), value: draft.time_zone, at: 2 },
    { key: "owner", label: t("signUp.stepNames.owner"), value: draft.ownerEmail, at: 3 },
    {
      key: "appointments",
      label: t("signUp.summaryAppointments"),
      value: t("signUp.summaryAppointmentsHelp"),
      at: 2,
    },
    {
      key: "reminders",
      label: t("signUp.summaryReminders"),
      value: t("signUp.summaryRemindersHelp"),
      at: 2,
    },
  ];

  return (
    <aside className="grid content-start gap-3 rounded-xl border p-4 lg:sticky lg:top-4">
      <h2 className="font-semibold">{t("signUp.summary")}</h2>
      <ul className="grid gap-3 text-sm">
        {rows.map((row) => (
          <li key={row.key} className={cn("grid", row.at > reached && "opacity-50")}>
            <span className="font-semibold">{row.label}</span>
            <span className="text-muted-foreground">{row.value}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
