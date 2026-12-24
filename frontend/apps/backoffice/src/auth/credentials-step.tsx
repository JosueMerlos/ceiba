import { useTranslation } from "@ceiba/i18n";
import {
  Button,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
} from "@ceiba/ui";
import { useForm } from "react-hook-form";
import { FormError, StepHeader } from "./auth-frame";

export interface Credentials {
  email: string;
  password: string;
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface CredentialsStepProps {
  /** Why the person is back here, when a sign-in could not finish. */
  notice?: string;
  error?: string;
  pending: boolean;
  onSubmit(credentials: Credentials): Promise<void>;
}

export function CredentialsStep({ notice, error, pending, onSubmit }: CredentialsStepProps) {
  const { t } = useTranslation("backoffice");
  const form = useForm<Credentials>({ defaultValues: { email: "", password: "" } });
  const submit = form.handleSubmit(({ email, password }) =>
    onSubmit({ email: email.trim(), password }),
  );

  return (
    <Form {...form}>
      <form onSubmit={submit} noValidate className="grid w-full max-w-95 gap-4.5">
        <StepHeader title={t("login.title")} description={t("login.intro")} />
        {notice ? (
          <p
            role="status"
            className="rounded-lg border bg-secondary px-3.5 py-2.5 text-sm text-secondary-foreground"
          >
            {notice}
          </p>
        ) : null}
        <FormField
          control={form.control}
          name="email"
          rules={{
            validate: (value) =>
              value.trim() === ""
                ? t("login.emailRequired")
                : EMAIL_SHAPE.test(value.trim()) || t("login.emailInvalid"),
          }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("login.email")}</FormLabel>
              <FormControl>
                <Input {...field} type="email" autoComplete="username" autoFocus />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          rules={{ required: t("login.passwordRequired") }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("login.password")}</FormLabel>
              <FormControl>
                <Input {...field} type="password" autoComplete="current-password" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {error ? <FormError>{error}</FormError> : null}
        <Button type="submit" size="lg" className="h-12" loading={pending}>
          {t("login.submit")}
        </Button>
        <p className="text-[0.8125rem] text-muted-foreground">{t("login.note")}</p>
      </form>
    </Form>
  );
}
