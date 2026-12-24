import { describeError, isApiError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, LoadingState, buttonVariants, cn } from "@ceiba/ui";
import { Check } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { MINIMUM_PASSWORD, PasswordField } from "../invitation/password-field";
import { useConfirmReset, useResetLink } from "./api";
import { Badge, ResetCard, Title, UnusableLink } from "./reset-card";

const codeOf = (error: unknown) => (isApiError(error) ? error.code : undefined);

/** /restablecer#<token>: sets the new password. It opens no session. */
export function NewPasswordPage() {
  const { t } = useTranslation(["signIn", "common", "errors"]);
  const location = useLocation();
  const navigate = useNavigate();
  // Kept here and taken out of the address at once: it is a credential.
  const [token] = useState(() => location.hash.slice(1));
  const link = useResetLink(token);
  const confirm = useConfirmReset();
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (location.hash) void navigate(location.pathname, { replace: true });
  }, [location.hash, location.pathname, navigate]);

  const unusable = (error: unknown) => codeOf(error) === "auth.reset_link_invalid";
  if (token === "" || unusable(link.error) || unusable(confirm.error)) return <UnusableLink />;

  if (confirm.isSuccess)
    return (
      <ResetCard>
        <Badge icon={Check} />
        <Title title={t("signIn:reset.done.title")}>{t("signIn:reset.done.body")}</Title>
        <Link to="/login" className={buttonVariants({ size: "lg" })}>
          {t("signIn:reset.done.signIn")}
        </Link>
      </ResetCard>
    );

  if (link.isPending) return <LoadingState label={t("common:loading")} className="min-h-svh" />;
  if (link.isError)
    return (
      <ResetCard>
        <p role="alert">{describeError(link.error, t)}</p>
        <Button type="button" onClick={() => void link.refetch()}>
          {t("common:retry")}
        </Button>
      </ResetCard>
    );

  const breached = codeOf(confirm.error) === "auth.password_breached";
  const ready = password.length >= MINIMUM_PASSWORD && !breached;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) confirm.mutate({ token, password });
  };

  return (
    <ResetCard>
      <Title title={t("signIn:reset.fresh.title")}>
        {t("signIn:reset.fresh.intro", { email: link.data.data.email })}
      </Title>
      <form onSubmit={submit} noValidate className="grid gap-5">
        <PasswordField
          label={t("signIn:reset.fresh.label")}
          value={password}
          invalid={false}
          rejection={breached ? describeError(confirm.error, t) : undefined}
          onChange={(value) => {
            if (confirm.isError) confirm.reset();
            setPassword(value);
          }}
        />
        <p className="rounded-xl bg-muted px-3.5 py-3 text-sm leading-relaxed">
          {t("signIn:reset.fresh.closes")}
        </p>
        {confirm.isError && !breached ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {describeError(confirm.error, t)}
          </p>
        ) : null}
        <Button
          type="submit"
          size="lg"
          loading={confirm.isPending}
          aria-disabled={!ready}
          className={cn(!ready && "bg-muted text-muted-foreground hover:bg-muted")}
        >
          {t("signIn:reset.fresh.submit")}
        </Button>
      </form>
    </ResetCard>
  );
}
