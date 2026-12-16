import { useTranslation } from "@ceiba/i18n";
import { Button, toast } from "@ceiba/ui";
import { useId, useState } from "react";
import { ResponsiveFormDialog } from "../../../platform/ui/responsive-form-dialog";
import { useFormDialogLabels } from "../../../platform/ui/use-form-dialog-labels";
import {
  useCreateBranch,
  usePutBranchSchedule,
  useUpdateBranch,
  type Branch,
} from "../api/catalog";
import type { SchedulePayload } from "../lib/schedule";
import { BranchForm, type BranchCreateValues, type BranchEditValues } from "./branch-form";
import { ScheduleListEditor } from "./schedule-editor/schedule-list-editor";

type Step = "data" | "schedule";
const STEPS: readonly Step[] = ["data", "schedule"];

/**
 * Creating a branch on a phone: the data creates it, and its weekly hours follow (a branch without hours takes no
 * bookings). Going back to the data after creating edits the branch already created, never a second one.
 */
export function NewBranchScreen({
  defaultTimeZone,
  onOpenChange,
  onDirtyChange,
  onDone,
}: {
  defaultTimeZone: string;
  onOpenChange(open: boolean): void;
  onDirtyChange?(dirty: boolean): void;
  /** The branch exists (with or without hours): the page opens its detail. */
  onDone(branchId: string): void;
}) {
  const { t } = useTranslation("appointments");
  const labels = useFormDialogLabels();
  const formId = useId();
  const [step, setStep] = useState<Step>("data");
  const [created, setCreated] = useState<Branch | null>(null);
  const create = useCreateBranch();
  const update = useUpdateBranch();
  const putSchedule = usePutBranchSchedule(created?.id ?? "");
  // Unsaved changes of the step on screen: closing with none leaves without asking.
  const [dirty, setDirty] = useState(false);
  const reportDirty = (next: boolean) => {
    setDirty(next);
    onDirtyChange?.(next);
  };

  async function saveData(values: BranchCreateValues, idempotencyKey: string) {
    if (created) {
      const { name, address = null, phone_e164 = null } = values;
      const { data } = await update.mutateAsync({
        id: created.id,
        body: { name, address, phone_e164 },
      });
      setCreated(data);
    } else {
      const { data } = await create.mutateAsync({ body: values, idempotencyKey });
      setCreated(data);
      toast.success(t("catalog.branches.dialog.created"));
    }
    reportDirty(false);
    setStep("schedule");
  }

  async function saveSchedule(payload: SchedulePayload) {
    if (!created) return;
    await putSchedule.mutateAsync(payload);
    toast.success(t("catalog.branches.dialog.scheduleSaved"));
    onDone(created.id);
  }

  return (
    <ResponsiveFormDialog
      open
      onOpenChange={(open) => {
        // Once created, closing leaves the branch as it is and shows it.
        if (!open && created) onDone(created.id);
        else onOpenChange(open);
      }}
      {...labels.steps}
      title={t("catalog.branches.dialog.newTitle")}
      steps={STEPS.map((id) => ({
        id,
        label: t(`catalog.branches.dialog.steps.${id}`),
        optional: id === "schedule",
      }))}
      step={step}
      onBack={() => {
        reportDirty(false);
        setStep("data");
      }}
      formId={formId}
      dirty={dirty}
      continueLabel={t("catalog.branches.dialog.createAndContinue")}
      finishLabel={t("catalog.branches.dialog.saveSchedule")}
      pending={step === "data" ? create.isPending || update.isPending : putSchedule.isPending}
    >
      {step === "data" ? (
        <BranchForm
          key={created?.updated_at ?? "new"}
          id={formId}
          mode="create"
          defaultTimeZone={created?.time_zone ?? defaultTimeZone}
          onSubmit={saveData}
          onDirtyChange={reportDirty}
        />
      ) : null}
      {step === "schedule" && created ? (
        <ScheduleListEditor
          slots={[]}
          formId={formId}
          onSave={saveSchedule}
          onDirtyChange={reportDirty}
          branchName={created.name}
          timeZone={created.time_zone}
          ownerKind="professional"
          compact
          shortcutsHint={t("catalog.schedule.sheet.newHint")}
          showTotal
        />
      ) : null}
    </ResponsiveFormDialog>
  );
}

/** A branch's name, address and phone: full screen on a phone, a modal on a computer. The zone stays as created. */
export function EditBranchDialog({
  branch,
  onOpenChange,
  onDirtyChange,
}: {
  branch: Branch;
  onOpenChange(open: boolean): void;
  onDirtyChange?(dirty: boolean): void;
}) {
  const { t } = useTranslation("appointments");
  const labels = useFormDialogLabels();
  const formId = useId();
  const update = useUpdateBranch();
  const [dirty, setDirty] = useState(false);

  async function save(values: BranchEditValues) {
    await update.mutateAsync({ id: branch.id, body: values });
    toast.success(t("catalog.branches.dialog.updated"));
    onOpenChange(false);
  }

  return (
    <ResponsiveFormDialog
      open
      onOpenChange={onOpenChange}
      {...labels.plain}
      title={t("catalog.branches.dialog.dataTitle")}
      description={branch.name}
      dirty={dirty}
      footer={
        <Button type="submit" form={formId} loading={update.isPending}>
          {t("catalog.branchForm.save")}
        </Button>
      }
    >
      <BranchForm
        id={formId}
        mode="edit"
        branch={branch}
        onSubmit={save}
        onDirtyChange={(next) => {
          setDirty(next);
          onDirtyChange?.(next);
        }}
      />
    </ResponsiveFormDialog>
  );
}
