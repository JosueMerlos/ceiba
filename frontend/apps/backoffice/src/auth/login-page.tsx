import {
  describeError,
  isApiError,
  usePlatformLoginMutation,
  usePlatformSessionQuery,
  useStartEnrollmentMutation,
  type PlatformEnrollment,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { LoadingState } from "@ceiba/ui";
import { useState } from "react";
import { Navigate } from "react-router";
import { AuthFrame } from "./auth-frame";
import { BackupCodeStep } from "./backup-code-step";
import { CodeStep } from "./code-step";
import { CredentialsStep, type Credentials } from "./credentials-step";
import { EnrollmentStep } from "./enrollment-step";
import { restartsSignIn } from "./pending-errors";

// The step lives only here: not in the URL nor in the browser. Reloading starts over, as the pending session is not
// something to resume.
type Step =
  | { name: "credentials"; notice?: string }
  | { name: "verify"; backup: boolean }
  | { name: "enroll"; enrollment: PlatformEnrollment };

export function LoginPage() {
  const { t } = useTranslation(["backoffice", "errors"]);
  const [step, setStep] = useState<Step>({ name: "credentials" });
  // Only before signing in: with a pending session the check answers 404, and that drops the token the next step needs.
  const session = usePlatformSessionQuery({ enabled: step.name === "credentials" });
  const login = usePlatformLoginMutation();
  const startEnrollment = useStartEnrollmentMutation();

  if (session.data) return <Navigate to="/" replace />;

  const restart = (error: unknown) => {
    // A 404 only says the route is not there for this request: to the person, the time to finish ran out.
    const expired = isApiError(error) && error.status === 404;
    login.reset();
    startEnrollment.reset();
    setStep({
      name: "credentials",
      notice: expired ? t("backoffice:login.expired") : describeError(error, t),
    });
  };

  // The enrollment is requested from the sign-in itself, so it happens exactly once: asking again would replace the
  // secret behind the code on screen.
  const submitCredentials = async (credentials: Credentials) => {
    try {
      const { data } = await login.mutateAsync(credentials);
      if (data.step === "verify") return setStep({ name: "verify", backup: false });

      const enrollment = (await startEnrollment.mutateAsync()).data;
      startEnrollment.reset();
      setStep({ name: "enroll", enrollment });
    } catch (error) {
      if (restartsSignIn(error)) restart(error);
    }
  };

  const failure = login.error ?? startEnrollment.error;

  return (
    <AuthFrame>
      {/* The form waits for the session check: its late 404 would discard the token the sign-in just received. */}
      {session.isPending ? <LoadingState label={t("backoffice:session.loading")} /> : null}
      {!session.isPending && step.name === "credentials" ? (
        <CredentialsStep
          notice={step.notice}
          error={failure && !restartsSignIn(failure) ? describeError(failure, t) : undefined}
          pending={login.isPending || startEnrollment.isPending}
          onSubmit={submitCredentials}
        />
      ) : null}
      {step.name === "verify" && !step.backup ? (
        <CodeStep
          onUseBackup={() => setStep({ name: "verify", backup: true })}
          onRestart={restart}
        />
      ) : null}
      {step.name === "verify" && step.backup ? (
        <BackupCodeStep
          onUseApp={() => setStep({ name: "verify", backup: false })}
          onRestart={restart}
        />
      ) : null}
      {step.name === "enroll" ? (
        <EnrollmentStep enrollment={step.enrollment} onRestart={restart} />
      ) : null}
    </AuthFrame>
  );
}
