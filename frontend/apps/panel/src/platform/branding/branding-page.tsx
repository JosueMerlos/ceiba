import {
  isApiError,
  useBrandingQuery,
  useUpdateBrandingMutation,
  type Branding,
  type BrandingFile,
} from "@ceiba/api-client";
import { analyzeBranding, readSurfaces } from "@ceiba/branding";
import { translator, useTranslation } from "@ceiba/i18n";
import { Button, Form, FormScreen, LoadingState, PageHeader, toast } from "@ceiba/ui";
import { Paintbrush } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useForm, useWatch } from "react-hook-form";
import { describeError } from "../errors/global-errors";
import { ForbiddenPage, NotFoundPage } from "../errors/status-pages";
import { useCan } from "../permissions/can";
import { LeaveConfirm } from "../ui/leave-confirm";
import { useLeaveGuard } from "../ui/use-leave-guard";
import { useCompactScreenWhileOpen } from "../ui/use-compact-screen";
import { useFormDialogLabels } from "../ui/use-form-dialog-labels";
import { useMe } from "../me/me-provider";
import {
  FILE_MAX_BYTES,
  formFieldFor,
  savedAssetUrl,
  toBrandingInput,
  toChanges,
  toFormValues,
  type BrandingFormValues,
} from "./branding-form";
import { BrandingPreview } from "./branding-preview";
import { BrandingSections } from "./branding-sections";
import { useBrandingFiles } from "./use-branding-files";

export const BRANDING_PERMISSION = "platform.branding.update";
const FORM_ID = "branding-form";

/** /settings/branding: guards on the permission (the API checks it again) and loads what is saved. */
export function BrandingPage() {
  const { context } = useMe();
  const allowed = useCan()(BRANDING_PERMISSION);
  const { organization, company } = context;
  const query = useBrandingQuery(organization?.id, company?.id, { enabled: allowed });
  const { t } = useTranslation("common");

  if (!allowed) return <ForbiddenPage />;
  if (!organization || !company) return <NotFoundPage />;
  if (!query.data) return <LoadingState label={t("loading")} />;

  return (
    <BrandingEditor
      saved={query.data.data}
      target={{ organizationId: organization.id, companyId: company.id, slug: company.slug }}
      companyName={company.name}
    />
  );
}

// The save button may be far from where a general error shows: focusing it brings it into view.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

interface BrandingEditorProps {
  saved: Branding;
  target: { organizationId: string; companyId: string; slug: string };
  companyName: string;
}

function BrandingEditor({ saved, target, companyName }: BrandingEditorProps) {
  const { t } = useTranslation(["branding", "errors"]);
  const form = useForm<BrandingFormValues>({ defaultValues: toFormValues(saved) });
  const files = useBrandingFiles();
  const update = useUpdateBrandingMutation(target);
  const labels = useFormDialogLabels();
  // A phone shows the preview first and opens the fields over the whole screen. That screen lives in the URL
  // (`?form=edit`), so the browser's Back closes it without leaving Marca.
  const navigate = useNavigate();
  const location = useLocation();
  const [search] = useSearchParams();
  const editing = search.get("form") === "edit";
  const compact = useCompactScreenWhileOpen(editing);
  const screenOpen = compact && editing;
  // A computer has no full screen to show: the leftover parameter would keep a later narrowing from offering it.
  const strayEditing = editing && !compact;
  useEffect(() => {
    if (strayEditing) void navigate({ search: "" }, { replace: true });
  }, [strayEditing, navigate]);
  const pushed = (location.state as { pushed?: boolean } | null)?.pushed === true;
  const leaveGuard = useLeaveGuard();
  const openScreen = () => void navigate({ search: "?form=edit" }, { state: { pushed: true } });
  const closeScreen = () => {
    leaveGuard.markLeaving();
    if (pushed) void navigate(-1);
    else void navigate({ search: "" }, { replace: true });
  };
  const [unmapped, setUnmapped] = useState<unknown>(null);

  const values = useWatch({ control: form.control });
  const [surfaces] = useState(() => readSurfaces(document.documentElement));
  const analysis = useMemo(
    () => analyzeBranding(toBrandingInput(values as BrandingFormValues), surfaces),
    [values, surfaces],
  );

  const fileUrl = (name: BrandingFile) => {
    if (files.chosen[name]) return files.chosen[name].url;
    return files.removed.includes(name) ? null : savedAssetUrl(saved, name);
  };
  const previews = {
    logo: fileUrl("logo"),
    banner: fileUrl("banner"),
    favicon: fileUrl("favicon"),
  };

  // Removing a file that was only chosen, never saved, changes nothing.
  const removedSaved = files.removed.filter((name) => saved.assets[name] !== null);

  const onSubmit = form.handleSubmit((submitted) => {
    setUnmapped(null);
    if (!withinSizeLimits()) return;
    update.mutate(toChanges(submitted, files.files, removedSaved), {
      onSuccess: (response) => {
        form.reset(toFormValues(response.data));
        files.reset();
        toast.success(t("branding:actions.saved"));
        if (screenOpen) closeScreen();
      },
      onError: (error) => showServerErrors(error),
    });
  });

  // Blocks the submit when a chosen file is over its kind's limit, with the same message the API's 422 would give.
  function withinSizeLimits() {
    const tooBig = (Object.keys(files.files) as BrandingFile[]).filter(
      (kind) => files.files[kind]!.size > FILE_MAX_BYTES[kind],
    );
    tooBig.forEach((kind, index) =>
      form.setError(
        kind,
        { type: "client", message: t("branding:errors.code.file_too_large") },
        { shouldFocus: index === 0 },
      ),
    );
    return tooBig.length === 0;
  }

  // 413: the whole body was refused (by the API or by the proxy), so no field is to blame; it is shown as a general message.
  // 422: each error goes under its field and the first one takes focus; anything else is a general message.
  function showServerErrors(error: unknown) {
    if (isApiError(error) && error.status === 413) return setUnmapped(error);
    if (!isApiError(error) || error.status !== 422) return;
    const translate = translator(t);
    let leftover = false;
    error.errors.forEach((fieldError, index) => {
      const name = formFieldFor(fieldError.field);
      if (!name) {
        leftover = true;
        return;
      }
      const isColor = name.endsWith("Color") && fieldError.code === "invalid";
      const message = isColor
        ? t("branding:errors.invalidColor")
        : translate(`branding:errors.code.${fieldError.code}`, {
            defaultValue: fieldError.message,
          });
      form.setError(name, { type: "server", message }, { shouldFocus: index === 0 });
    });
    if (leftover) setUnmapped(error);
  }

  const name = (values.brandName ?? "").trim() || companyName;
  const dirty =
    form.formState.isDirty || Object.keys(files.files).length > 0 || removedSaved.length > 0;
  // The phone's full screen holds the browser's Back while it has unsaved changes, as the catalog forms do.
  const { setDirty: setLeaveDirty, reset: resetLeave, blocker } = leaveGuard;
  useEffect(() => setLeaveDirty(screenOpen && dirty), [screenOpen, dirty, setLeaveDirty]);

  const { reset: resetForm } = form;
  const { reset: resetFiles } = files;
  const discardChanges = useCallback(() => {
    resetForm();
    resetFiles();
    setUnmapped(null);
  }, [resetForm, resetFiles]);

  // However the full screen closes (its own close, Back, a save), what was not saved is dropped: it asked first when
  // there was something.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !screenOpen) {
      discardChanges();
      resetLeave();
    }
    wasOpen.current = screenOpen;
  }, [screenOpen, discardChanges, resetLeave]);

  const fields = (
    // Native form so Enter in a field saves; Form above is only the react-hook-form context.
    <form id={FORM_ID} onSubmit={onSubmit} noValidate>
      {/* A form with several text fields only submits on Enter when it has a submit button. */}
      <button type="submit" tabIndex={-1} aria-hidden="true" className="sr-only" />
      <BrandingSections
        name={name}
        vars={analysis.vars}
        previews={previews}
        onSelectFile={(name, file) => files.select(name, file)}
        onRemoveFile={files.remove}
      />
    </form>
  );
  const preview = {
    analysis,
    name,
    tagline: values.tagline ?? "",
    logoUrl: previews.logo,
  };
  const generalError = unmapped ? (
    <p
      ref={focusOnMount}
      tabIndex={-1}
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm font-medium text-destructive"
    >
      {describeError(unmapped, t)}
    </p>
  ) : null;
  const saveButton = (
    <Button type="submit" form={FORM_ID} loading={update.isPending} className="font-bold">
      {update.isPending ? t("branding:actions.saving") : t("branding:actions.save")}
    </Button>
  );
  const canDiscard = dirty && !update.isPending;

  return (
    <Form {...form}>
      <PageHeader
        eyebrow={t("branding:section")}
        title={t("branding:title")}
        description={t("branding:description")}
        actions={
          compact ? (
            <Button type="button" onClick={openScreen}>
              <Paintbrush aria-hidden="true" />
              {t("branding:edit")}
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {/* aria-disabled, not disabled: discarding leaves nothing to discard, and the focus must not be lost. */}
              <Button
                type="button"
                variant="outline"
                aria-disabled={!canDiscard}
                onClick={() => canDiscard && discardChanges()}
                className="font-semibold aria-disabled:cursor-default aria-disabled:opacity-50"
              >
                {t("branding:actions.discard")}
              </Button>
              {saveButton}
            </div>
          )
        }
      />

      {compact ? (
        <>
          {/* Only one preview at a time: while the full screen is open, it shows its own. */}
          {screenOpen ? null : <BrandingPreview {...preview} />}
          <FormScreen
            open={screenOpen}
            onOpenChange={(open) => (open ? openScreen() : closeScreen())}
            {...labels.plain}
            screenLabels={labels.screen}
            dirty={dirty}
            title={t("branding:edit")}
            footer={saveButton}
          >
            {generalError}
            {fields}
            <BrandingPreview {...preview} />
          </FormScreen>
        </>
      ) : (
        <div className="@container grid gap-5">
          {generalError}
          {/* By the sheet's own width, not the window's: the sidebar may be open or collapsed. */}
          <div className="grid items-start gap-7 @min-[56.75rem]:grid-cols-[minmax(0,1fr)_22.5rem]">
            {fields}
            <BrandingPreview
              {...preview}
              className="w-full max-w-110 @min-[56.75rem]:sticky @min-[56.75rem]:top-0"
            />
          </div>
        </div>
      )}
      <LeaveConfirm blocker={blocker} />
    </Form>
  );
}
