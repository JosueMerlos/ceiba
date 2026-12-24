import {
  describeError,
  isApiError,
  pendingSignIn,
  queryKeys,
  useLoginMutation,
  useSessionQuery,
  type PendingSignIn,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  CeibaMark,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  Input,
  LoadingState,
} from "@ceiba/ui";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useSearchParams } from "react-router";
import { SecondStep } from "./lazy-second-step";
import { safeReturnPath } from "./return-path";

// Native react-hook-form validation (no zod or resolver: they weigh on panel startup and two fields do not need them).
// Only checks the name@domain.tld shape; the API validates the email for real.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { t } = useTranslation(["auth", "common", "errors"]);
  const [params] = useSearchParams();
  const next = safeReturnPath(params.get("next"));
  const sessionExpired = params.get("expired") === "1";
  // A refetch on reconnect would drop the second step, or leave before the backup codes are saved.
  const session = useSessionQuery({ refetchOnReconnect: false });

  // With a live session (or one just started: login leaves it in the cache) there is nothing to do here.
  if (session.isSuccess) return <Navigate to={next} replace />;
  if (session.isPending) return <LoadingState label={t("common:loading")} className="min-h-svh" />;

  return (
    <div className="grid min-h-svh bg-card md:grid-cols-2 md:gap-2 md:bg-sidebar md:p-2">
      <aside
        aria-hidden="true"
        className="relative hidden overflow-hidden px-12 py-10 md:flex md:flex-col md:justify-between"
      >
        {/* Trunk growth rings: the screen's only decorative gesture. */}
        <div
          className="pointer-events-none absolute -right-45 -bottom-50 size-150 rounded-full text-border"
          style={{
            backgroundImage:
              "repeating-radial-gradient(circle at center, transparent 0 39px, currentColor 39px 40px)",
          }}
        />
        <div className="relative flex items-center gap-2.5">
          <CeibaMark className="size-7.5" />
          <span className="font-display text-[1.375rem] font-bold">{t("common:appName")}</span>
        </div>
        <p className="relative max-w-110 font-display text-[2.75rem] leading-[1.08] font-semibold tracking-tight text-balance text-accent-foreground">
          {t("auth:login.tagline")}
        </p>
      </aside>

      <main className="flex flex-col items-center gap-10 px-5 pt-6 pb-8 md:justify-center md:rounded-2xl md:border md:bg-card md:px-6 md:py-10">
        <div className="flex items-center gap-2.5 self-start md:hidden">
          <CeibaMark className="size-7" />
          <span className="font-display text-xl font-bold">{t("common:appName")}</span>
        </div>
        <SignIn expiredSession={sessionExpired} />
      </main>
    </div>
  );
}

function SignIn({ expiredSession }: { expiredSession: boolean }) {
  const { t } = useTranslation(["auth", "errors"]);
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<PendingSignIn>();
  const [stepExpired, setStepExpired] = useState(false);
  const notice = stepExpired
    ? t("auth:login.expiredStep")
    : expiredSession
      ? t("errors:sessionExpired")
      : undefined;

  if (pending)
    return (
      <div className="w-full max-w-100">
        <SecondStep
          pending={pending}
          onDone={(session) => queryClient.setQueryData(queryKeys.session, session)}
          onExpired={() => {
            setPending(undefined);
            setStepExpired(true);
          }}
          onLeave={() => setPending(undefined)}
        />
      </div>
    );

  return (
    <div className="w-full max-w-100">
      <h1 className="font-display text-3xl font-semibold">{t("auth:login.title")}</h1>
      <p className="mt-1.5 mb-4.5 text-muted-foreground">{t("auth:login.intro")}</p>
      {notice ? (
        <p
          role="status"
          className="mb-4.5 rounded-lg border bg-secondary px-3.5 py-2.5 text-sm text-secondary-foreground"
        >
          {notice}
        </p>
      ) : null}
      <LoginForm
        onPending={(next) => {
          setStepExpired(false);
          setPending(next);
        }}
      />
    </div>
  );
}

function LoginForm({ onPending }: { onPending(pending: PendingSignIn): void }) {
  const { t } = useTranslation(["auth", "errors"]);
  const login = useLoginMutation();
  const [reveal, setReveal] = useState(false);
  const form = useForm({
    defaultValues: { email: "", password: "" },
  });

  const locked = isApiError(login.error) && login.error.code === "auth.locked";
  const retryAfter = isApiError(login.error) ? login.error.retryAfter : undefined;
  const { reset } = login;

  // The wait is over on its own: the button comes back without reloading.
  useEffect(() => {
    if (!locked || !retryAfter) return;
    const timer = setTimeout(reset, retryAfter * 1000);
    return () => clearTimeout(timer);
  }, [locked, retryAfter, reset]);

  // With a session, login puts it in the cache and LoginPage navigates to the return path on its own.
  const onSubmit = form.handleSubmit((values) =>
    login
      .mutateAsync(
        { ...values, email: values.email.trim() },
        { onError: () => form.setFocus("password") },
      )
      .then((answer) => {
        const pending = pendingSignIn(answer);
        if (pending) onPending(pending);
      })
      .catch(() => undefined),
  );

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} noValidate className="grid gap-5">
        <FormField
          control={form.control}
          name="email"
          rules={{
            validate: (value) =>
              value.trim() === ""
                ? t("auth:login.emailRequired")
                : EMAIL_SHAPE.test(value.trim()) || t("auth:login.emailInvalid"),
          }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("auth:login.email")}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  onChange={(event) => {
                    // The lock belongs to an account: another address may try.
                    if (locked) reset();
                    field.onChange(event);
                  }}
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoFocus
                  placeholder={t("auth:login.emailPlaceholder")}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          rules={{ required: t("auth:login.passwordRequired") }}
          render={({ field }) => (
            <FormItem>
              <div className="flex items-baseline justify-between gap-3">
                <FormLabel>{t("auth:login.password")}</FormLabel>
                <Link
                  to="/restablecer/solicitar"
                  className="py-1 text-[0.8125rem] font-semibold text-primary"
                >
                  {t("auth:login.forgot")}
                </Link>
              </div>
              <div className="relative">
                <FormControl>
                  <Input
                    {...field}
                    type={reveal ? "text" : "password"}
                    autoComplete="current-password"
                    className="pr-11"
                  />
                </FormControl>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-0 right-0 text-muted-foreground"
                  aria-label={reveal ? t("auth:login.hidePassword") : t("auth:login.showPassword")}
                  onClick={() => setReveal((current) => !current)}
                >
                  {reveal ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Button>
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        {locked ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-3 leading-relaxed text-destructive"
          >
            <strong>{t("auth:login.locked.title")}</strong>{" "}
            {t("auth:login.locked.body", { count: Math.ceil((retryAfter ?? 60) / 60) })}{" "}
            <Link to="/restablecer/solicitar" className="font-semibold underline">
              {t("auth:login.locked.reset")}
            </Link>
            .
          </p>
        ) : login.isError ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm font-medium text-destructive"
          >
            {describeError(login.error, t)}
          </p>
        ) : null}

        <Button
          type="submit"
          size="lg"
          loading={login.isPending}
          disabled={locked}
          className={locked ? "bg-muted text-muted-foreground disabled:opacity-100" : undefined}
        >
          {login.isPending ? t("auth:login.submitting") : t("auth:login.submit")}
        </Button>
      </form>
    </Form>
  );
}
