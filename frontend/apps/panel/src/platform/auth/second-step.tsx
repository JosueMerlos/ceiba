import { describeError, isApiError, type PendingSignIn } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, CodeInput, Input, Label, LoadingState } from "@ceiba/ui";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { BackupCodesStep } from "../invitation/backup-codes-step";
import { TotpActivation } from "../users/totp-activation";
import { useSecondFactor, useSignInEnrollment } from "./api";

type Session = Awaited<ReturnType<ReturnType<typeof useSecondFactor>["verify"]["mutateAsync"]>>;

export interface SecondStepProps {
  pending: PendingSignIn;
  onDone(session: Session): void;
  /** The pending sign-in is no longer valid: back to the password, saying why. */
  onExpired(): void;
  onLeave(): void;
}

const timedOut = (error: unknown) => isApiError(error) && error.status === 401;

/** What follows a right password while there is still no session. */
export function SecondStep(props: SecondStepProps) {
  const { abandon } = useSecondFactor();
  const leave = () => abandon.mutate(undefined, { onSettled: props.onLeave });
  return props.pending.step === "enroll" ? (
    <Setup {...props} onLeave={leave} />
  ) : (
    <Verify {...props} onLeave={leave} />
  );
}

function Heading({ title, intro }: { title: string; intro: string }) {
  return (
    <header className="grid gap-1.5">
      <h1 className="font-display text-3xl leading-tight font-semibold">{title}</h1>
      <p className="text-muted-foreground">{intro}</p>
    </header>
  );
}

function TextButton({
  muted,
  onClick,
  children,
}: {
  muted?: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`min-h-11 text-left font-bold ${muted ? "text-muted-foreground" : "text-primary"}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Verify({ onDone, onExpired, onLeave }: SecondStepProps) {
  const { t } = useTranslation(["signIn", "errors"]);
  const { verify } = useSecondFactor();
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [attempted, setAttempted] = useState(false);
  const id = useId();
  const help = useId();
  const complete = backup ? code.trim() !== "" : code.length === 6;
  const missing = attempted && !complete;

  const switchTo = (value: boolean) => {
    setBackup(value);
    setCode("");
    setAttempted(false);
    verify.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (!complete) return;
    verify.mutate(backup ? { backup_code: code.trim() } : { totp_code: code }, {
      onSuccess: onDone,
      onError: (error) => {
        if (timedOut(error)) onExpired();
      },
    });
  };

  const failure = missing
    ? t(backup ? "signIn:backup.required" : "signIn:code.incomplete")
    : !verify.error
      ? undefined
      : backup && isApiError(verify.error) && verify.error.code === "auth.totp_invalid"
        ? t("signIn:backup.invalid")
        : describeError(verify.error, t);

  return (
    <form onSubmit={submit} noValidate className="grid gap-4.5">
      <Heading
        title={t(backup ? "signIn:backup.title" : "signIn:code.title")}
        intro={t(backup ? "signIn:backup.intro" : "signIn:code.intro")}
      />
      {backup ? (
        <div className="grid gap-1.5">
          <Label htmlFor={id}>{t("signIn:backup.label")}</Label>
          <Input
            id={id}
            value={code}
            autoComplete="off"
            autoFocus
            placeholder={t("signIn:backup.placeholder")}
            aria-describedby={help}
            aria-invalid={!!failure}
            className="tracking-widest"
            onChange={(event) => setCode(event.target.value)}
          />
          <p id={help} className="text-[0.8125rem] text-muted-foreground">
            {t("signIn:backup.help")}
          </p>
        </div>
      ) : (
        <CodeInput
          length={6}
          value={code}
          onChange={setCode}
          label={t("signIn:code.group")}
          digitLabel={(position) => t("signIn:code.digit", { position })}
          invalid={!!failure}
        />
      )}
      {failure ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {failure}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={verify.isPending}>
        {t("signIn:code.submit")}
      </Button>
      <div className="grid border-t pt-2">
        {backup ? (
          <>
            <TextButton onClick={() => switchTo(false)}>{t("signIn:backup.useCode")}</TextButton>
            <p className="rounded-xl bg-muted px-3.5 py-3 text-sm leading-relaxed">
              <strong>{t("signIn:backup.noCodesTitle")}</strong> {t("signIn:backup.noCodes")}
            </p>
          </>
        ) : (
          <>
            <TextButton onClick={() => switchTo(true)}>{t("signIn:code.useBackup")}</TextButton>
            <TextButton muted onClick={onLeave}>
              {t("signIn:code.otherAccount")}
            </TextButton>
          </>
        )}
      </div>
    </form>
  );
}

function Setup({ pending, onDone, onExpired, onLeave }: SecondStepProps) {
  const { t } = useTranslation(["signIn", "invitation", "common", "errors"]);
  const { start, confirm } = useSignInEnrollment(pending.csrf_token);
  // Held back: handing the session over now would leave this screen before the codes are saved.
  const [session, setSession] = useState<Session>();

  useEffect(() => {
    if (timedOut(start.error)) onExpired();
  }, [start.error, onExpired]);

  if (start.isError)
    return (
      <div className="grid gap-3">
        <p role="alert">{describeError(start.error, t)}</p>
        <Button type="button" onClick={() => void start.refetch()}>
          {t("common:retry")}
        </Button>
        <TextButton muted onClick={onLeave}>
          {t("signIn:setup.leave")}
        </TextButton>
      </div>
    );
  if (!start.data) return <LoadingState label={t("common:loading")} />;

  const enrollment = start.data.data;
  const codes = enrollment.backup_codes ?? [];
  if (session) return <BackupCodesStep codes={codes} onDone={() => onDone(session)} />;

  return (
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <span className="text-[0.8125rem] font-bold text-primary">{t("signIn:setup.eyebrow")}</span>
        <Heading title={t("signIn:setup.title")} intro={t("signIn:setup.intro")} />
      </div>
      <TotpActivation
        namespace="invitation:totp"
        enrollment={{ qr_svg: enrollment.qr_svg, secret_key: enrollment.secret_key }}
        inlineKey
        codeLabel={t("invitation:totp.codeStep")}
        submitLabel={t("signIn:setup.submit")}
        pending={confirm.isPending}
        error={confirm.error}
        onSubmit={(code) =>
          confirm.mutate(code, {
            onSuccess: (opened) => (codes.length ? setSession(opened) : onDone(opened)),
            onError: (error) => {
              if (timedOut(error)) onExpired();
            },
          })
        }
      />
      <TextButton muted onClick={onLeave}>
        {t("signIn:setup.leave")}
      </TextButton>
    </div>
  );
}
