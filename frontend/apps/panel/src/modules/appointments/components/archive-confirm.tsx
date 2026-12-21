import { useTranslation } from "@ceiba/i18n";
import { ActionDialog, ActionSheet, Button } from "@ceiba/ui";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import type { ArchiveFlowState } from "../lib/use-archive-flow";

export type ArchiveEntity = "services" | "professionals" | "resources";

interface ArchiveConfirmProps {
  entity: ArchiveEntity;
  /** The branch a resource belongs to: archiving it stops its use there. */
  branchName?: string;
  state: ArchiveFlowState | null;
  pending: boolean;
  pausing: boolean;
  onCancel(): void;
  onConfirm(): void;
  onPause(): void;
  /** Opens the agenda where the next appointment is; absent where the archive is never refused. */
  onSeeAgenda?(branchId: string, startsAt: string): void;
}

/**
 * The question before archiving: what happens to the record, and the red answer. When appointments ahead keep it from
 * being archived, the same dialog says how many and offers to see them or to pause it instead. A dialog on a computer,
 * a sheet from the bottom on a phone.
 */
export function ArchiveConfirm({
  entity,
  branchName,
  state,
  pending,
  pausing,
  onCancel,
  onConfirm,
  onPause,
  onSeeAgenda,
}: ArchiveConfirmProps) {
  const { t } = useTranslation("appointments");
  const compact = useCompactScreen();
  const Frame = compact ? ActionSheet : ActionDialog;
  const name = state?.target.name ?? "";
  const copy = `catalog.${entity}.archiveConfirm` as const;

  const blocked = state?.step === "blocked" ? state.upcoming : null;
  // Only professionals and resources are ever refused; anything else reads as a person.
  const refused =
    `catalog.archiveBlocked.${entity === "resources" ? "resources" : "professionals"}` as const;
  const lines = blocked
    ? [
        t(`${refused}.count`, { count: blocked.upcoming_count }),
        t("catalog.archiveBlocked.pauseHint"),
      ]
    : [
        entity === "resources"
          ? t("catalog.resources.archiveConfirm.effect", { branch: branchName ?? "" })
          : t(`catalog.${entity}.archiveConfirm.effect`),
        t(`${copy}.history`),
        t("catalog.archive.restoreHint"),
      ];

  const actions = blocked ? (
    <>
      {onSeeAgenda ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onCancel();
            onSeeAgenda(blocked.next_branch_id, blocked.next_starts_at);
          }}
        >
          {t("catalog.archiveBlocked.seeAgenda")}
        </Button>
      ) : null}
      <Button type="button" loading={pausing} onClick={onPause}>
        {t("catalog.archiveBlocked.pauseNow")}
      </Button>
    </>
  ) : (
    <Button type="button" variant="destructive" loading={pending} onClick={onConfirm}>
      {t(`${copy}.confirm`)}
    </Button>
  );

  return (
    <Frame
      open={state !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={blocked ? t(`${refused}.title`, { name }) : t(`${copy}.title`, { name })}
      description={
        <ul className="grid gap-2">
          {lines.map((line) => (
            <li key={line} className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground/70"
              />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      }
      cancelLabel={t("catalog.archive.cancel")}
      actions={actions}
    />
  );
}
