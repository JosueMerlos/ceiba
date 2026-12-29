import { useTranslation } from "@ceiba/i18n";
import { toast, initials } from "@ceiba/ui";
import { Plus } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useCan } from "../../../platform/permissions/can";
import { ResponsiveFormDialog } from "../../../platform/ui/responsive-form-dialog";
import { useFormDialogLabels } from "../../../platform/ui/use-form-dialog-labels";
import type { Branch } from "../api/catalog";
import { resourceOwnerApi, useOwnerReads, useOwnerWrites } from "../api/owners";
import { useCreateResource, useUpdateResource, type Resource } from "../api/resources";
import { createOrUpdate, useCreationSteps } from "../lib/use-creation-steps";
import { catalogStatusOf } from "../api/shared";
import { BranchSwitcher } from "./branch-switcher";
import { useOwnerAccess } from "./owner-sections";
import { OwnerScheduleTab, OwnerTimeOffsTab } from "./owner-tabs";
import { ResourceForm, type ResourceFormValues } from "./resource-form";
import { TabNote } from "./unsaved-mark";

type Section = "data" | "schedule" | "timeOffs";

/** The sections of a resource the user can write, in the order the modal shows them. */
export function useResourceSections(): Section[] {
  const can = useCan();
  const access = useOwnerAccess();
  return [
    ...(can("appointments.resource.manage") ? (["data"] as const) : []),
    ...(access.scheduleManage ? (["schedule"] as const) : []),
    ...(access.timeOffManage ? (["timeOffs"] as const) : []),
  ];
}

interface ResourceDialogProps {
  branch: Branch;
  onOpenChange(open: boolean): void;
  /** Whether the open section has unsaved changes (the page holds the browser's Back while it does). */
  onDirtyChange?(dirty: boolean): void;
}

/**
 * Creating a resource: the data creates it and the weekly hours follow as an optional step (absences are added later,
 * when editing). Going back and continuing again updates the resource already created, never a second one.
 */
export function NewResourceDialog({ branch, onOpenChange, onDirtyChange }: ResourceDialogProps) {
  const { t } = useTranslation(["appointments", "common"]);
  const labels = useFormDialogLabels();
  const steps = useResourceSections().filter((id) => id !== "timeOffs");
  const formId = useId();
  const flow = useCreationSteps<Section, Resource>(steps, () => onOpenChange(false));
  useEffect(() => onDirtyChange?.(flow.dirty), [flow.dirty, onDirtyChange]);
  const { step, created } = flow;

  const create = useCreateResource(branch.id);
  const update = useUpdateResource(branch.id);
  const reads = useOwnerReads(resourceOwnerApi, branch.id, created?.id ?? "", {
    schedule: created !== null && step === "schedule",
    timeOffs: false,
  });
  const writes = useOwnerWrites(resourceOwnerApi, branch.id, created?.id ?? "");

  const saveData = (values: ResourceFormValues) =>
    createOrUpdate(flow, {
      create: () => create.mutateAsync(values),
      update: (id) => update.mutateAsync({ id, body: values }),
    });

  return (
    <ResponsiveFormDialog
      open
      onOpenChange={onOpenChange}
      {...labels.steps}
      className="sm:max-w-[800px]"
      leading={created ? initials(created.name) : <Plus />}
      title={created ? created.name : t("catalog.resources.panelNewTitle")}
      description={
        created ? t("catalog.resources.createdSubtitle") : t("catalog.resources.firstStepSubtitle")
      }
      steps={steps.map((id) => ({
        id,
        label: t(`catalog.resources.sections.${id}`),
        optional: id !== "data",
      }))}
      step={step}
      onBack={flow.back}
      onSkip={flow.next}
      formId={formId}
      dirty={flow.mustSubmit}
      onContinue={flow.next}
      pending={step === "data" ? create.isPending || update.isPending : writes.pending.schedule}
    >
      {step === "data" ? (
        <ResourceForm
          id={formId}
          resource={created ?? undefined}
          onSubmit={saveData}
          onDirtyChange={flow.setDirty}
        />
      ) : null}
      {created && step === "schedule" ? (
        <OwnerScheduleTab
          slots={reads.schedule}
          branch={branch}
          ownerKind="resource"
          writes={writes}
          formId={formId}
          onDirtyChange={flow.setDirty}
          onSaved={flow.next}
        />
      ) : null}
    </ResponsiveFormDialog>
  );
}

/** Editing a resource: one tab per section the user can write, each with the footer's single save. */
export function EditResourceDialog({
  branch,
  resource,
  onOpenChange,
  onDirtyChange,
}: ResourceDialogProps & { resource: Resource }) {
  const { t } = useTranslation(["appointments", "common"]);
  const labels = useFormDialogLabels();
  const sections = useResourceSections();
  const access = useOwnerAccess();
  const [blocked, setBlocked] = useState(false);
  const formId = useId();
  const [tab, setTab] = useState<Section>(sections[0] ?? "data");
  const [dirty, setDirty] = useState(false);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const update = useUpdateResource(branch.id);
  const reads = useOwnerReads(resourceOwnerApi, branch.id, resource.id, {
    schedule: tab === "schedule" || (tab === "timeOffs" && access.scheduleRead),
    timeOffs: tab === "timeOffs",
  });
  const writes = useOwnerWrites(resourceOwnerApi, branch.id, resource.id);

  async function saveData(values: ResourceFormValues) {
    await update.mutateAsync({ id: resource.id, body: values });
    toast.success(t("catalog.resources.updated"));
  }

  // Hours and absences have a form only once their data loaded: until then the footer has nothing to submit.
  const footer = {
    data: { editable: true, pending: update.isPending },
    schedule: { editable: reads.schedule.isSuccess, pending: writes.pending.schedule },
    timeOffs: { editable: reads.timeOffs.isSuccess, pending: writes.pending.timeOffs },
  }[tab];
  const label = (id: Section) => t(`catalog.resources.sections.${id}`);

  return (
    <ResponsiveFormDialog
      open
      onOpenChange={onOpenChange}
      {...labels.tabs}
      className="sm:max-w-[800px]"
      leading={initials(resource.name)}
      leadingShape="square"
      roomy
      recordChrome={tab === "timeOffs"}
      title={resource.name}
      description={[
        t(`catalog.resources.kinds.${resource.kind}`),
        t(`catalog.resources.status.${catalogStatusOf(resource)}`),
      ].join(" · ")}
      saveBlocked={tab === "timeOffs" && blocked}
      tabs={sections.map((id) => ({ id, label: label(id) }))}
      tab={tab}
      onTabChange={(next) => {
        setTab(next as Section);
        setDirty(false);
      }}
      dirty={dirty}
      formId={footer.editable ? formId : undefined}
      saveLabel={tab === "timeOffs" ? t("catalog.timeOffForm.create") : labels.tabs.saveLabel}
      pending={footer.pending}
      note={<TabNote tab={label(tab)} dirty={dirty} />}
    >
      {tab === "data" ? (
        <ResourceForm
          id={formId}
          resource={resource}
          onSubmit={saveData}
          onDirtyChange={setDirty}
        />
      ) : null}
      {tab === "schedule" ? (
        <OwnerScheduleTab
          slots={reads.schedule}
          branch={branch}
          ownerKind="resource"
          writes={writes}
          formId={footer.editable ? formId : undefined}
          onDirtyChange={setDirty}
        />
      ) : null}
      {tab === "timeOffs" ? (
        <OwnerTimeOffsTab
          timeOffs={reads.timeOffs}
          schedule={reads.schedule}
          ownerKind="resource"
          onBlockedChange={setBlocked}
          switcher={
            <BranchSwitcher
              label={t("catalog.timeOffs.title")}
              branches={[branch]}
              value={branch.id}
              dirty={dirty}
              onChange={() => {}}
            />
          }
          branch={branch}
          writes={writes}
          formId={formId}
          onDirtyChange={setDirty}
        />
      ) : null}
    </ResponsiveFormDialog>
  );
}
