import { useTranslation } from "@ceiba/i18n";
import { Button, toast } from "@ceiba/ui";
import { useEffect, useId, useState } from "react";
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
 * Creating a branch in two steps, a centered modal on a computer and the whole screen on a phone: the data creates it,
 * and its weekly hours follow (a branch without hours takes no bookings). Going back to the data after creating edits
 * the branch already created, never a second one.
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
  const dataFormId = useId();
  const scheduleFormId = useId();
  const [step, setStep] = useState<Step>("data");
  const [created, setCreated] = useState<Branch | null>(null);
  const create = useCreateBranch();
  const update = useUpdateBranch();
  const putSchedule = usePutBranchSchedule(created?.id ?? "");
  // Each step keeps its own unsaved changes: going back to the data keeps the week being drawn.
  const [dataDirty, setDataDirty] = useState(false);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const dirty = dataDirty || scheduleDirty;
  // The modal's footer: what is still missing, else where the flow stands (and, with the hours, how many days open).
  const [name, setName] = useState("");
  const [openDays, setOpenDays] = useState(0);
  const counter = labels.screen.stepCounter(STEPS.indexOf(step) + 1, STEPS.length);
  const note =
    step === "schedule"
      ? t("catalog.branches.dialog.opens", { step: counter, count: openDays })
      : name.trim() === ""
        ? t("catalog.branches.dialog.missingName")
        : counter;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  async function createBranch(values: BranchCreateValues, idempotencyKey: string) {
    const { data } = await create.mutateAsync({ body: values, idempotencyKey });
    setCreated(data);
    toast.success(t("catalog.branches.dialog.created"));
    setDataDirty(false);
    setStep("schedule");
  }

  // After going back, the data step edits the branch already created, never a second one.
  async function updateBranch(values: BranchEditValues) {
    if (!created) return;
    const { data } = await update.mutateAsync({ id: created.id, body: values });
    setCreated(data);
    setDataDirty(false);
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
      note={note}
      onBack={() => setStep("data")}
      formId={step === "data" ? dataFormId : scheduleFormId}
      dirty={dirty}
      continueLabel={
        created
          ? t("catalog.branches.dialog.saveAndContinue")
          : t("catalog.branches.dialog.createAndContinue")
      }
      finishLabel={t("catalog.branches.dialog.saveSchedule")}
      pending={step === "data" ? create.isPending || update.isPending : putSchedule.isPending}
    >
      {step === "data" ? (
        created ? (
          <BranchForm
            key={created.updated_at}
            id={dataFormId}
            mode="edit"
            branch={created}
            onSubmit={updateBranch}
            onDirtyChange={setDataDirty}
            onNameChange={setName}
          />
        ) : (
          <BranchForm
            id={dataFormId}
            mode="create"
            defaultTimeZone={defaultTimeZone}
            onSubmit={createBranch}
            onDirtyChange={setDataDirty}
            onNameChange={setName}
          />
        )
      ) : null}
      {created ? (
        <div hidden={step !== "schedule"}>
          <ScheduleListEditor
            slots={[]}
            formId={scheduleFormId}
            onSave={saveSchedule}
            onDirtyChange={setScheduleDirty}
            branchName={created.name}
            timeZone={created.time_zone}
            ownerKind="professional"
            compact
            shortcutsHint={t("catalog.schedule.sheet.newHint")}
            showTotal
            onOpenDaysChange={setOpenDays}
          />
        </div>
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
