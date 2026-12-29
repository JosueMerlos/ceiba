import { useTranslation } from "@ceiba/i18n";
import { Button, initials, toast } from "@ceiba/ui";
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { ResponsiveFormDialog } from "../../../platform/ui/responsive-form-dialog";
import { useCompactScreenWhileOpen } from "../../../platform/ui/use-compact-screen";
import { useFormDialogLabels } from "../../../platform/ui/use-form-dialog-labels";
import { useCreateService, useUpdateService, type Service } from "../api/catalog";
import { ServiceForm, type ServiceFormValues } from "./service-form";

interface ServiceDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Absent = create. */
  service?: Service;
  currency: "NIO" | "USD";
  categories: readonly string[];
  /** Whether the form has unsaved changes (the page holds the browser's Back while it does). */
  onDirtyChange?(dirty: boolean): void;
}

/** Create or edit a service in one step, with the single save button in the footer. */
export function ServiceDialog({
  open,
  onOpenChange,
  service,
  currency,
  categories,
  onDirtyChange,
}: ServiceDialogProps) {
  const { t } = useTranslation(["appointments", "common"]);
  const compact = useCompactScreenWhileOpen(open);
  const labels = useFormDialogLabels();
  const formId = useId();
  const create = useCreateService();
  const update = useUpdateService();
  const [dirty, setDirty] = useState(false);

  async function save(values: ServiceFormValues) {
    if (service) {
      await update.mutateAsync({ id: service.id, body: values });
      toast.success(t("catalog.services.updated"));
    } else {
      await create.mutateAsync({ ...values, position: 0 });
      toast.success(t("catalog.services.created"));
    }
    onOpenChange(false);
  }

  return (
    <ResponsiveFormDialog
      open={open}
      onOpenChange={onOpenChange}
      {...labels.plain}
      title={service ? t("catalog.services.edit") : t("catalog.services.panelNewTitle")}
      description={service?.name}
      dirty={dirty}
      leading={service ? initials(service.name) : <Plus />}
      leadingShape="square"
      roomy
      recordChrome
      className={compact ? undefined : "sm:max-w-[860px]"}
      note={service && !compact ? t("catalog.serviceForm.branchValuesKept") : undefined}
      footer={
        <>
          {/* The phone's header already leaves the form. */}
          {compact ? null : (
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common:cancel")}
            </Button>
          )}
          <Button type="submit" form={formId} loading={create.isPending || update.isPending}>
            {service ? t("catalog.serviceForm.save") : t("catalog.serviceForm.create")}
          </Button>
        </>
      }
    >
      <ServiceForm
        key={service ? `${service.id}:${service.updated_at}` : "new"}
        id={formId}
        service={service}
        currency={service?.currency ?? currency}
        categories={categories}
        onSubmit={save}
        onDirtyChange={(next) => {
          setDirty(next);
          onDirtyChange?.(next);
        }}
      />
    </ResponsiveFormDialog>
  );
}
