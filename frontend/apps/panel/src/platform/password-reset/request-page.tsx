import { describeError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, Input, Label } from "@ceiba/ui";
import { Mail } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { useRequestReset } from "./api";
import { BackToSignIn, Badge, ResetCard, Title } from "./reset-card";

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** /restablecer/solicitar: asks for the link. The answer is the same with or without an account. */
export function RequestResetPage() {
  const { t } = useTranslation(["signIn", "errors"]);
  const request = useRequestReset();
  const [email, setEmail] = useState("");
  const [attempted, setAttempted] = useState(false);
  const id = useId();
  const address = email.trim();
  const invalid = attempted && !EMAIL_SHAPE.test(address);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (EMAIL_SHAPE.test(address)) request.mutate(address);
  };

  if (request.isSuccess)
    return (
      <ResetCard>
        <Badge icon={Mail} />
        <header className="grid gap-2">
          <h1 className="font-display text-[1.75rem] leading-tight font-semibold">
            {t("signIn:reset.sent.title")}
          </h1>
          <p className="text-muted-foreground">
            {t("signIn:reset.sent.bodyStart")}{" "}
            <strong className="break-all text-foreground">{request.variables}</strong>
            {t("signIn:reset.sent.bodyEnd")}
          </p>
        </header>
        <p className="rounded-xl bg-muted px-3.5 py-3 text-sm leading-relaxed">
          {t("signIn:reset.sent.hint")}
        </p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setEmail("");
            setAttempted(false);
            request.reset();
          }}
        >
          {t("signIn:reset.sent.again")}
        </Button>
        <BackToSignIn />
      </ResetCard>
    );

  return (
    <ResetCard>
      <Title title={t("signIn:reset.ask.title")}>{t("signIn:reset.ask.intro")}</Title>
      <form onSubmit={submit} noValidate className="grid gap-5">
        <div className="grid gap-1.5">
          <Label htmlFor={id}>{t("signIn:reset.ask.email")}</Label>
          <Input
            id={id}
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            aria-invalid={invalid}
            onChange={(event) => setEmail(event.target.value)}
          />
          {invalid ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {t("signIn:reset.ask.emailInvalid")}
            </p>
          ) : null}
        </div>
        {request.isError ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {describeError(request.error, t)}
          </p>
        ) : null}
        <Button type="submit" size="lg" loading={request.isPending}>
          {t("signIn:reset.ask.submit")}
        </Button>
      </form>
      <BackToSignIn />
    </ResetCard>
  );
}
