import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import type { Draft } from "./draft";

const INDENT = ["", "pl-4", "pl-8"];

/**
 * What will exist when the operator creates it, as the tree it will be. A node is filled once its step
 * is reached and dimmed before.
 */
export function Summary({ draft, reached }: { draft: Draft; reached: number }) {
  const { t } = useTranslation("backoffice");
  const currency = t(`organization.currency.${draft.currency as "NIO" | "USD"}`);
  const nodes = [
    {
      key: "organization",
      depth: 0,
      at: 0,
      label: draft.name || t("signUp.stepNames.organization"),
      detail: t("signUp.stepNames.organization"),
    },
    {
      key: "company",
      depth: 1,
      at: 1,
      label: draft.companyName || t("signUp.stepNames.company"),
      detail: draft.slug ? `ceiba.app/c/${draft.slug}, ${currency}` : currency,
    },
    {
      key: "branch",
      depth: 2,
      at: 2,
      label: draft.branchName || t("signUp.stepNames.branch"),
      detail: draft.time_zone,
    },
    {
      key: "appointments",
      depth: 2,
      at: 1,
      label: t("signUp.summaryAppointments"),
      detail: t("signUp.summaryAppointmentsHelp"),
    },
    {
      key: "reminders",
      depth: 2,
      at: 1,
      label: t("signUp.summaryReminders"),
      detail: t("signUp.summaryRemindersHelp"),
    },
    {
      key: "invitation",
      depth: 1,
      at: 3,
      label: t("signUp.summaryInvitation", {
        name: draft.ownerName || t("signUp.stepNames.owner"),
      }),
      detail: t("signUp.summaryInvitationHelp"),
    },
  ];

  return (
    <aside
      aria-label={t("signUp.summary")}
      className="grid content-start gap-3 rounded-xl border bg-muted p-4 lg:col-span-2 xl:col-span-1"
    >
      <h2 className="text-sm font-bold">{t("signUp.summary")}</h2>
      <ul className="grid gap-2.5 text-sm">
        {nodes.map((node) => {
          const on = node.at <= reached;
          return (
            <li
              key={node.key}
              data-node={node.key}
              className={cn("flex items-start gap-2.5", INDENT[node.depth], !on && "opacity-60")}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1.5 size-2.5 shrink-0 rounded-[3px]",
                  on ? "bg-primary" : "border border-muted-foreground",
                )}
              />
              <span className="grid min-w-0 gap-px">
                <span className="font-semibold break-words">{node.label}</span>
                <span className="text-xs break-words text-muted-foreground">{node.detail}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
