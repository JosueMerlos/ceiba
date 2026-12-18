import type { BrandingFile } from "@ceiba/api-client";
import { FONT_CHOICES, FONT_FAMILIES, type BrandVars, type FontChoice } from "@ceiba/branding";
import { loadBrandFont } from "@ceiba/branding/react";
import { useTranslation } from "@ceiba/i18n";
import {
  ColorField,
  FileDrop,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  cn,
} from "@ceiba/ui";
import { ImageIcon } from "lucide-react";
import { useEffect, useId, type ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { BrandMark } from "./brand-mark";
import { BrandStylePicker } from "./brand-style-picker";
import {
  COLOR_FIELDS,
  FILE_FIELDS,
  fromFontField,
  isValidColorInput,
  shownColor,
  toFontField,
  type BrandingFormValues,
} from "./branding-form";
import { sectionTitle } from "./section-title";

const FILE_ACCEPT = "image/png,image/jpeg,image/webp";

interface BrandingSectionsProps {
  /** Name and colors being edited: they draw the initials that stand for a missing logo. */
  name: string;
  vars: BrandVars;
  previews: Record<BrandingFile, string | null>;
  onSelectFile: (name: BrandingFile, file: File) => void;
  onRemoveFile: (name: BrandingFile) => void;
}

/** Fields of the brand, by section. It only renders inputs: state lives in the form and in `useBrandingFiles`. */
export function BrandingSections(props: BrandingSectionsProps) {
  // Every style and font sample is drawn in its own face, and the preview needs the one that gets picked.
  useEffect(() => FONT_CHOICES.forEach((choice) => void loadBrandFont(choice)), []);
  return (
    <div className="@container grid gap-5.5">
      <CompanySection />
      <BrandStylePicker />
      <ColorsSection />
      <FontSection />
      <FilesSection {...props} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="grid gap-2.5">
      <h2 id={titleId} className={sectionTitle}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function CompanySection() {
  const { t } = useTranslation("branding");
  const { control } = useFormContext<BrandingFormValues>();
  return (
    <Section title={t("company.title")}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] items-start gap-3">
        <FormField
          control={control}
          name="brandName"
          rules={{ maxLength: { value: 80, message: t("errors.tooLong") } }}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="font-semibold">{t("company.brandName")}</FormLabel>
              <FormControl>
                <Input {...field} autoComplete="organization" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={control}
          name="tagline"
          rules={{ maxLength: { value: 140, message: t("errors.tooLong") } }}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="gap-1 font-semibold">
                {t("company.tagline")}{" "}
                <span className="font-normal text-muted-foreground">{t("company.optional")}</span>
              </FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </Section>
  );
}

function ColorsSection() {
  const { t } = useTranslation("branding");
  const { control } = useFormContext<BrandingFormValues>();
  return (
    <Section title={t("colors.title")}>
      <div className="grid items-start gap-3 @min-[34rem]:grid-cols-3">
        {COLOR_FIELDS.map((name) => (
          <FormField
            key={name}
            control={control}
            name={name}
            rules={{ validate: (value) => isValidColorInput(value) || t("errors.invalidColor") }}
            render={({ field }) => (
              <FormItem>
                <FormLabel className="font-semibold">{t(`colors.${name}.name`)}</FormLabel>
                <FormControl>
                  <ColorField
                    name={field.name}
                    onBlur={field.onBlur}
                    ref={field.ref}
                    value={field.value}
                    onValueChange={field.onChange}
                    aria-label={t(`colors.${name}.label`)}
                    pickerLabel={t("colors.picker", {
                      name: t(`colors.${name}.label`).toLowerCase(),
                    })}
                    fallbackColor={shownColor(name, "")}
                    placeholder="#RRGGBB"
                  />
                </FormControl>
                <FormDescription className="text-xs">{t(`colors.${name}.hint`)}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("colors.hint")}</p>
    </Section>
  );
}

function FontSection() {
  const { t } = useTranslation("branding");
  const { control } = useFormContext<BrandingFormValues>();
  return (
    <FormField
      control={control}
      name="fontChoice"
      render={({ field }) => (
        <fieldset>
          <legend className="mb-2.5">
            <h2 className={sectionTitle}>{t("fonts.title")}</h2>
          </legend>
          <div className="flex flex-wrap gap-2.5">
            {FONT_CHOICES.map((choice) => (
              <FontOption
                key={choice}
                choice={choice}
                checked={fromFontField(field.value) === choice}
                onSelect={() => field.onChange(toFontField(choice))}
              />
            ))}
          </div>
        </fieldset>
      )}
    />
  );
}

interface FontOptionProps {
  choice: FontChoice;
  checked: boolean;
  onSelect: () => void;
}

function FontOption({ choice, checked, onSelect }: FontOptionProps) {
  const { t } = useTranslation("branding");
  return (
    <label
      className={cn(
        "relative flex h-14 cursor-pointer items-center gap-2 rounded-xl border bg-card px-3.5 transition-colors hover:bg-muted",
        "has-checked:border-primary has-checked:bg-accent has-checked:ring-1 has-checked:ring-primary has-checked:ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
      )}
    >
      <input
        type="radio"
        name="fontChoice"
        value={choice}
        checked={checked}
        onChange={onSelect}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className="w-9 text-[1.375rem] font-semibold"
        style={{ fontFamily: FONT_FAMILIES[choice] }}
      >
        {t("style.sample")}
      </span>
      <span className="grid">
        <span className="text-sm font-semibold">{t(`fonts.${choice}.name`)}</span>{" "}
        <span className="text-xs text-muted-foreground">{t(`fonts.${choice}.description`)}</span>
      </span>
    </label>
  );
}

function FilesSection({ name, vars, previews, onSelectFile, onRemoveFile }: BrandingSectionsProps) {
  const { t } = useTranslation("branding");
  const form = useFormContext<BrandingFormValues>();
  return FILE_FIELDS.map((file) => {
    const title = t(`files.${file}.name`);
    const label = { name: title.toLowerCase() };
    return (
      <FormField
        key={file}
        control={form.control}
        name={file}
        render={({ field }) => (
          <FormItem>
            <FormControl>
              <FileDrop
                ref={field.ref}
                accept={FILE_ACCEPT}
                previewUrl={previews[file]}
                previewAlt={t("files.previewAlt", label)}
                chooseLabel={t("files.choose", label)}
                replaceLabel={t("files.replace", label)}
                removeLabel={t("files.remove", label)}
                placeholder={
                  file === "logo" ? (
                    <BrandMark name={name} vars={vars} className="size-full text-[1.375rem]" />
                  ) : (
                    <span className="grid size-full place-items-center bg-muted text-muted-foreground">
                      <ImageIcon className="size-6" aria-hidden="true" />
                    </span>
                  )
                }
                onSelect={(chosen) => {
                  form.clearErrors(file);
                  onSelectFile(file, chosen);
                }}
                onRemove={() => {
                  form.clearErrors(file);
                  onRemoveFile(file);
                }}
              >
                <h2>
                  <FormLabel className={sectionTitle}>{title}</FormLabel>
                </h2>
                <FormDescription className="mt-0.5">{t(`files.${file}.hint`)}</FormDescription>
                <FormMessage className="mt-0.5" />
              </FileDrop>
            </FormControl>
          </FormItem>
        )}
      />
    );
  });
}
