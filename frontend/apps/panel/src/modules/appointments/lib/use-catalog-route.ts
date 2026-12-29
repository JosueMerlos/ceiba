import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useLeaveGuard } from "../../../platform/ui/use-leave-guard";

type FormKind = "new" | "edit";

const formKind = (value: string | null): FormKind | null =>
  value === "new" || value === "edit" ? value : null;

interface CatalogRouteOptions {
  /** The list's path, e.g. `/services`; the detail is `/services/:id`. */
  base: string;
  /** Whether the user may create: without it `?form=new` is ignored (a shared link opens nothing). */
  canCreate: boolean;
  /** Whether the user may edit the open record: without it `?form=edit` is ignored. */
  canEdit: boolean;
}

interface LocationState {
  /** The entry was pushed from the list (or from the detail for a form): going back returns there. */
  pushed?: boolean;
}

/**
 * The catalog page's open record and form, kept in the URL so the phone's Back closes them without leaving the panel
 * and a link opens the same view: the detail is the `:id` segment and the form is `?form=new|edit`. The record is read
 * from the live list, so one that disappears closes its detail; the record being edited stays until the form closes,
 * even if a save takes it out of the current filter.
 */
export function useCatalogRoute<T extends { id: string }>(
  list: readonly T[] | undefined,
  { base, canCreate, canEdit }: CatalogRouteOptions,
) {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [search] = useSearchParams();
  const form = formKind(search.get("form"));
  const [editing, setEditing] = useState<T | null>(null);
  // The list control the record was opened from, to give focus back to it.
  const opener = useRef<Element | null>(null);

  const live = id ? list?.find((item) => item.id === id) : undefined;
  const keptForEdit =
    form === "edit" && editing !== null && editing.id === id ? editing : undefined;
  const selected = live ?? keptForEdit;
  const pushed = (location.state as LocationState | null)?.pushed === true;

  const guard = useLeaveGuard();
  const { reset } = guard;
  useEffect(() => {
    if (form === null) reset();
  }, [form, reset]);

  const back = useCallback(
    (fallback: string) => {
      if (pushed) void navigate(-1);
      else void navigate(fallback, { replace: true });
    },
    [navigate, pushed],
  );

  const closeForm = () => {
    guard.markLeaving();
    back(id ? `${base}/${id}` : base);
  };

  return {
    selected,
    select: (next: string) => {
      opener.current = document.activeElement;
      // From an open detail the next one replaces it: closing goes back to the list.
      void navigate(
        `${base}/${next}`,
        id ? { replace: true, state: location.state } : { state: { pushed: true } },
      );
    },
    returnFocus: () => {
      const target = opener.current;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    },
    close: () => back(base),
    creating: form === "new" && canCreate,
    edited: form === "edit" && canEdit ? selected : undefined,
    // A new record opens over the list, never over an open card: closing it goes back to where it was opened.
    openNew: () =>
      void navigate({ pathname: base, search: "?form=new" }, { state: { pushed: true } }),
    openEdit: (item: T) => {
      setEditing(item);
      void navigate(`${base}/${item.id}?form=edit`, { state: { pushed: true } });
    },
    onOpenChange: (open: boolean) => {
      if (!open) closeForm();
    },
    /** The form finished elsewhere (a created record): replaces the form's entry without asking. */
    leaveTo: (path: string) => guard.leaveTo(path, location.state),
    /** The open form reports whether it has unsaved changes, so Back asks first. */
    setFormDirty: guard.setDirty,
    blocker: guard.blocker,
  };
}

export type CatalogRoute<T extends { id: string }> = ReturnType<typeof useCatalogRoute<T>>;
