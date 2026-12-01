import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import { Check } from "lucide-react";
import { useId } from "react";

interface ProfessionalBranchesProps {
  branches: readonly { id: string; name: string }[];
  assignedIds: readonly string[];
  /** `appointments.professional.assign`; the caller decides. */
  canAssign: boolean;
  onAssign(branchId: string): void;
  onUnassign(branchId: string): void;
}

/** One toggle chip per branch: pressing assigns at once, pressing an assigned one removes it (each its own request). */
export function ProfessionalBranches({
  branches,
  assignedIds,
  canAssign,
  onAssign,
  onUnassign,
}: ProfessionalBranchesProps) {
  const { t } = useTranslation("appointments");
  const titleId = useId();
  return (
    <div role="group" aria-labelledby={titleId} className="grid gap-2">
      <span id={titleId} className="text-[0.8125rem] font-semibold">
        {t("catalog.professionalBranches.title")}
      </span>
      {branches.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("catalog.professionalBranches.empty")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {branches.map((branch) => {
            const assigned = assignedIds.includes(branch.id);
            return (
              <button
                key={branch.id}
                type="button"
                aria-pressed={assigned}
                disabled={!canAssign}
                onClick={() => (assigned ? onUnassign(branch.id) : onAssign(branch.id))}
                className={cn(
                  "inline-flex h-[34px] items-center gap-1.5 rounded-full border text-sm font-semibold transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                  assigned
                    ? "border-primary/35 bg-accent pr-3 pl-2 text-accent-foreground"
                    : "border-border bg-card px-3 text-muted-foreground hover:text-foreground",
                )}
              >
                {assigned ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
                {branch.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
