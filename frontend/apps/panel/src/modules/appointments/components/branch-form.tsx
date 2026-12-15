import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ceiba/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { reportSubmitError } from "../../../platform/forms/report-submit-error";
import type { Branch } from "../api/catalog";
import { DEFAULT_TIME_ZONE, TIME_ZONES } from "../lib/time-zones";
import { FormAlert } from "./form-alert";

/** What a create sends: the optional fields only when filled. */
export interface BranchCreateValues {
  name: string;
  time_zone: string;
  address?: string;
  phone_e164?: string;
}

/** What an edit sends: an emptied optional field is cleared with `null`. The zone is fixed at creation. */
export interface BranchEditValues {
  name: string;
  address: string | null;
  phone_e164: string | null;
}

const LOCAL_PREFIX = "+505";
const LOCAL_NUMBER = /^\d{8}$/;
const INTERNATIONAL = /^\+[1-9]\d{6,14}$/;
const LOCAL_STORED = /^\+505(\d{4})(\d{4})$/;

/**
 * The phone as typed, to E.164: eight digits are a Nicaraguan number (the prefix is shown beside the field); a number
 * typed with its own `+` keeps its country. `undefined` when it is neither, `""` when the field is empty.
 */
function toE164(typed: string): string | undefined {
  const compact = typed.replace(/[\s-]/g, "");
  if (compact === "") return "";
  if (compact.startsWith("+")) return INTERNATIONAL.test(compact) ? compact : undefined;
  return LOCAL_NUMBER.test(compact) ? `${LOCAL_PREFIX}${compact}` : undefined;
}

/** A stored number as the field shows it: a Nicaraguan one without its prefix, «2270 1234». */
function phoneField(e164: string | null): string {
  if (!e164) return "";
  const local = LOCAL_STORED.exec(e164);
  return local ? `${local[1]} ${local[2]}` : e164;
}

type BranchFormProps = {
  /** Present: the footer of a modal or full screen submits the form (`form={id}`) and the form has no button. */
  id?: string;
  onDirtyChange?(dirty: boolean): void;
} & (
  | {
      mode: "create";
      /** The context branch's zone: companies have none, so a new branch most likely shares its sibling's. */
      defaultTimeZone: string;
      /** `idempotencyKey` is stable across attempts of this form until one succeeds. */
      onSubmit(values: BranchCreateValues, idempotencyKey: string): Promise<unknown>;
    }
  | { mode: "edit"; branch: Branch; onSubmit(values: BranchEditValues): Promise<unknown> }
);

export function BranchForm(props: BranchFormProps) {
  const { t } = useTranslation(["appointments", "errors"]);
  const { id, onDirtyChange } = props;
  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, t("catalog.branchForm.errors.nameRequired")),
        address: z.string().max(255),
        phone: z
          .string()
          .refine(
            (value) => toE164(value) !== undefined,
            t("catalog.branchForm.errors.phoneInvalid"),
          ),
        time_zone: z.string().min(1),
      }),
    [t],
  );
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues:
      props.mode === "create"
        ? { name: "", address: "", phone: "", time_zone: props.defaultTimeZone }
        : {
            name: props.branch.name,
            address: props.branch.address ?? "",
            phone: phoneField(props.branch.phone_e164),
            time_zone: props.branch.time_zone,
          },
  });

  const dirty = form.formState.isDirty;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const defaultTimeZone = props.mode === "create" ? props.defaultTimeZone : DEFAULT_TIME_ZONE;
  const zones: readonly string[] = (TIME_ZONES as readonly string[]).includes(defaultTimeZone)
    ? TIME_ZONES
    : [defaultTimeZone, ...TIME_ZONES];

  const submit = form.handleSubmit(async (values) => {
    const name = values.name.trim();
    const address = values.address.trim();
    const phone = toE164(values.phone) ?? "";
    try {
      if (props.mode === "create") {
        await props.onSubmit(
          {
            name,
            time_zone: values.time_zone,
            ...(address ? { address } : {}),
            ...(phone ? { phone_e164: phone } : {}),
          },
          idempotencyKey,
        );
        setIdempotencyKey(crypto.randomUUID());
      } else {
        await props.onSubmit({ name, address: address || null, phone_e164: phone || null });
      }
    } catch (error) {
      reportSubmitError(error, form.setError, t, {
        name: "name",
        address: "address",
        phone_e164: "phone",
        time_zone: "time_zone",
      });
    }
  });

  return (
    <Form {...form}>
      <form id={id} onSubmit={submit} noValidate className="grid gap-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("catalog.branchForm.name")}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoComplete="off"
                  placeholder={t("catalog.branchForm.namePlaceholder")}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="address"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {t("catalog.branchForm.address")}{" "}
                <span className="font-normal text-muted-foreground">
                  {t("catalog.branchForm.optional")}
                </span>
              </FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoComplete="street-address"
                  placeholder={t("catalog.branchForm.addressPlaceholder")}
                />
              </FormControl>
              <FormDescription>{t("catalog.branchForm.addressHint")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="phone"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {t("catalog.branchForm.phone")}{" "}
                <span className="font-normal text-muted-foreground">
                  {t("catalog.branchForm.optional")}
                </span>
              </FormLabel>
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="text-sm font-semibold text-muted-foreground">
                  {t("catalog.branchForm.phonePrefix")}
                </span>
                <FormControl>
                  <Input
                    {...field}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="2270 1234"
                  />
                </FormControl>
              </div>
              <FormDescription>{t("catalog.branchForm.phoneHint")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        {props.mode === "create" ? (
          <FormField
            control={form.control}
            name="time_zone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("catalog.branchForm.timeZone")}</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {zones.map((zone) => (
                      <SelectItem key={zone} value={zone}>
                        {zone}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormDescription>{t("catalog.branchForm.timeZoneHint")}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        ) : null}

        <FormAlert>{form.formState.errors.root?.serverError?.message}</FormAlert>

        {id === undefined ? (
          <Button type="submit" loading={form.formState.isSubmitting}>
            {props.mode === "create"
              ? t("catalog.branchForm.create")
              : t("catalog.branchForm.save")}
          </Button>
        ) : null}
      </form>
    </Form>
  );
}
