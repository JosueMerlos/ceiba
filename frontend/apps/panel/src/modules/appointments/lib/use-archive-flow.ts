import { isApiError, type components } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { toast } from "@ceiba/ui";
import { useState } from "react";
import { describeError } from "../../../platform/errors/global-errors";
import { validationMessage } from "../../../platform/forms/api-error-messages";
import type { CatalogPlace, RestoreTarget } from "../api/shared";

type UpcomingDetails = components["schemas"]["UpcomingAppointmentsProblem"]["details"];

export interface Archivable {
  id: string;
  name: string;
  /** False when already paused: the blocked step then has no pause to offer. */
  active: boolean;
}

interface ArchiveMutation {
  /** Resolves with the place the record was archived in, so «Deshacer» restores it there. */
  mutate(
    id: string,
    options: { onSuccess?(place: CatalogPlace): void; onError?(error: unknown): void },
  ): void;
  isPending: boolean;
}

interface RestoreMutation {
  mutateAsync(target: RestoreTarget): Promise<{ data: { active: boolean } }>;
  isPending: boolean;
}

interface ArchiveFlowOptions {
  archive: ArchiveMutation;
  restore: RestoreMutation;
  /**
   * Only catalogs whose archive the API refuses for appointments ahead: pausing instead (sets `active`) and opening the
   * agenda where the next appointment is. Without it a refusal is an ordinary failure.
   */
  blockable?: {
    /** Resolves with the place it ran in; `at` sends it there instead of the current scope. */
    setActive(id: string, active: boolean, at?: CatalogPlace): Promise<CatalogPlace>;
    seeAgenda(branchId: string, startsAt: string): void;
  };
  /** The record just left the list: the page closes its detail if it was open. */
  onArchived?(id: string): void;
}

export type ArchiveFlowState =
  | { step: "confirm"; target: Archivable }
  | { step: "blocked"; target: Archivable; upcoming: UpcomingDetails };

const UPCOMING = "appointments.has_upcoming_appointments";

const userTaken = (error: unknown) =>
  isApiError(error) &&
  error.errors.some((item) => item.field === "user_id" && item.code === "taken");

function upcomingOf(error: unknown): UpcomingDetails | null {
  if (!isApiError(error) || error.code !== UPCOMING || !error.details) return null;
  const { upcoming_count, next_starts_at, next_branch_id } = error.details;
  return typeof upcoming_count === "number" &&
    typeof next_starts_at === "string" &&
    typeof next_branch_id === "string"
    ? { upcoming_count, next_starts_at, next_branch_id }
    : null;
}

/**
 * Archiving a catalog record: ask first, archive only on confirmation, and offer «Deshacer» afterwards. When the API
 * refuses because appointments still count on it, the same dialog explains why and offers pausing instead.
 */
export function useArchiveFlow({ archive, restore, blockable, onArchived }: ArchiveFlowOptions) {
  const { t } = useTranslation(["appointments", "errors"]);
  const [state, setState] = useState<ArchiveFlowState | null>(null);
  const [pausing, setPausing] = useState(false);
  const close = () => setState(null);

  // Awaited rather than per-call callbacks: a context switch may remount the page before the answer, and the notice must
  // still say how it went.
  const restoreRecord = async (target: Archivable, at?: CatalogPlace) => {
    try {
      const { data } = await restore.mutateAsync({ id: target.id, at });
      toast.success(
        t("catalog.archive.restored", {
          name: target.name,
          filter: t(`catalog.statusFilters.${data.active ? "active" : "paused"}`),
        }),
      );
    } catch (error) {
      // A 422 is left to the screen by the global error policy; any other failure is already reported there.
      const reason = validationMessage(error, t);
      if (reason === null) return;
      toast.error(
        userTaken(error)
          ? t("catalog.archive.restoreRefusedUserTaken", { name: target.name })
          : t("catalog.archive.restoreRefused", { name: target.name, reason }),
      );
    }
  };

  const confirm = () => {
    if (state?.step !== "confirm") return;
    const { target } = state;
    archive.mutate(target.id, {
      onSuccess: (place) => {
        close();
        onArchived?.(target.id);
        toast.success(t("catalog.archive.archived", { name: target.name }), {
          action: {
            label: t("catalog.archive.undo"),
            onClick: () => void restoreRecord(target, place),
          },
        });
      },
      onError: (error) => {
        const upcoming = upcomingOf(error);
        // Refusals are 422s, which the global error policy leaves to the screen: unless the blocked step explains one,
        // it is reported here. Any other failure is already reported globally. Cancel waits while archiving, so the id
        // check only guards a stale answer: one that lands after the dialog moved on or the page was left.
        const reason = upcoming ? null : validationMessage(error, t);
        if (upcoming && !blockable) toast.error(describeError(error, t));
        if (reason !== null) {
          toast.error(t("catalog.archive.archiveRefused", { name: target.name, reason }));
        }
        setState((current) =>
          upcoming && blockable && current?.target.id === target.id
            ? { step: "blocked", target, upcoming }
            : null,
        );
      },
    });
  };

  const changeActive = async (target: Archivable, active: boolean, at?: CatalogPlace) => {
    if (!blockable) return null;
    try {
      return await blockable.setActive(target.id, active, at);
    } catch (error) {
      toast.error(describeError(error, t));
      return null;
    }
  };

  const pause = async () => {
    if (state?.step !== "blocked" || !state.target.active) return;
    const { target } = state;
    setPausing(true);
    const place = await changeActive(target, false);
    setPausing(false);
    if (!place) return;
    close();
    toast.success(t("catalog.archive.paused", { name: target.name }), {
      action: {
        label: t("catalog.archive.undo"),
        onClick: () =>
          void changeActive(target, true, place).then(
            (resumed) =>
              resumed && toast.success(t("catalog.archive.resumed", { name: target.name })),
          ),
      },
    });
  };

  return {
    /** Opens the question; nothing reaches the API until it is confirmed. */
    request: (target: Archivable) => setState({ step: "confirm", target }),
    /** Restores from the current scope (the table or the detail). */
    restore: (target: Archivable) => void restoreRecord(target),
    restoring: restore.isPending,
    dialog: {
      state,
      pending: archive.isPending,
      pausing,
      onCancel: close,
      onConfirm: confirm,
      onPause: () => void pause(),
      onSeeAgenda: (branchId: string, startsAt: string) => blockable?.seeAgenda(branchId, startsAt),
    },
  };
}
