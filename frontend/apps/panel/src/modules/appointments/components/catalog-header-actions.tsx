import { Button, PageHeader } from "@ceiba/ui";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { Plus } from "lucide-react";
import { ReadOnlyBadge } from "./read-only-badge";

/**
 * The header action of a catalog page: "New" for whoever manages it; nothing for whoever only edits some sections of
 * existing records; the read-only badge for whoever can change nothing.
 */
export function CatalogHeaderActions({
  canManage,
  canEdit,
  newLabel,
  onNew,
}: {
  canManage: boolean;
  canEdit: boolean;
  newLabel: string;
  onNew(): void;
}) {
  if (canManage) {
    return (
      <Button type="button" onClick={onNew}>
        <Plus aria-hidden="true" />
        {newLabel}
      </Button>
    );
  }
  return canEdit ? null : <ReadOnlyBadge />;
}

/**
 * A catalog page's header. On a phone it drops the description and "New" (the floating button takes its place); the
 * read-only badge stays.
 */
export function CatalogPageHeader({
  title,
  description,
  ...actions
}: {
  title: string;
  description: string;
  canManage: boolean;
  canEdit: boolean;
  newLabel: string;
  onNew(): void;
}) {
  const compact = useCompactScreen();
  return (
    <PageHeader
      title={title}
      description={compact ? undefined : description}
      actions={compact && actions.canManage ? undefined : <CatalogHeaderActions {...actions} />}
    />
  );
}
