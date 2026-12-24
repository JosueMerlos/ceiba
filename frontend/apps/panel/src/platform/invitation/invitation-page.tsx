import { useQueryClient } from "@tanstack/react-query";
import {
  describeError,
  isApiError,
  pendingSignIn,
  useLoginMutation,
  useLogoutMutation,
  queryKeys,
  type PendingSignIn,
} from "@ceiba/api-client";
import { formatDate, translator, useTranslation } from "@ceiba/i18n";
import {
  Button,
  CeibaMark,
  Checkbox,
  Input,
  Label,
  LoadingState,
  buttonVariants,
  cn,
} from "@ceiba/ui";
import { Ban, Clock } from "lucide-react";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SecondStep } from "../auth/lazy-second-step";
import { problemText } from "../forms/problem-text";
import { useAcceptInvitation, useEnterPanel, useInvitationQuery, useViewer } from "./api";
import { OwnerStep } from "./owner-step";
import { MINIMUM_PASSWORD, PasswordField } from "./password-field";
import { PrivacyNotice } from "./privacy-notice";

const PROBLEMS = {
  "invitation.expired": "expired",
  "invitation.revoked": "revoked",
  "invitation.accepted": "accepted",
  "invitation.not_found": "notFound",
  "access.organization_suspended": "suspended",
  "invitation.owner_exists": "ownerExists",
} as const;

const problemOf = (error: unknown) =>
  isApiError(error) ? PROBLEMS[error.code as keyof typeof PROBLEMS] : undefined;

const isAccountExists = (error: unknown) =>
  isApiError(error) && error.code === "invitation.account_exists";

const isBreached = (error: unknown) => isApiError(error) && error.code === "auth.password_breached";

/** /invitacion/:token: what the link offers, and the way in (new account, or the one of that address). */
export function InvitationPage() {
  const { t } = useTranslation(["invitation", "common", "errors"]);
  const { token = "" } = useParams();
  const query = useInvitationQuery(token);
  const viewer = useViewer();
  const enter = useEnterPanel();
  const navigate = useNavigate();
  const accept = useAcceptInvitation(token);
  const queryClient = useQueryClient();
  // Held here: clearing the cache notifies nobody, so the page itself has to render again to ask anew.
  const logout = useLogoutMutation();
  const [owner, setOwner] = useState(false);

  async function intoPanel() {
    await enter();
    void navigate("/", { replace: true });
  }

  function join(body: Parameters<typeof accept.mutate>[0]) {
    accept.mutate(body, {
      // The account appeared after the page loaded: ask again, so that it offers to sign in.
      onError: (error) => {
        if (!isAccountExists(error)) return;
        // The session may be the one that ended: forget it rather than keep offering to join with it.
        void queryClient.resetQueries({ queryKey: queryKeys.session });
        void query.refetch();
      },
      onSuccess: (answer) => {
        if (answer.data.status === "totp_required") setOwner(true);
        else void intoPanel();
      },
    });
  }

  if (owner)
    return (
      <Frame>
        <OwnerStep
          token={token}
          admin={query.data?.data.role_key === "org_admin"}
          onDone={() => void intoPanel()}
        />
      </Frame>
    );

  const problem = problemOf(query.error) ?? problemOf(accept.error);
  if (problem) return <Problem kind={problem} />;
  if (query.isPending || viewer.pending)
    return <LoadingState label={t("common:loading")} className="min-h-svh" />;
  // A failed background refetch must not take away a sign-in in progress or the backup codes.
  if (query.isError && !query.data)
    return (
      <Frame>
        <p role="alert">{describeError(query.error, t)}</p>
        <Button type="button" onClick={() => void query.refetch()}>
          {t("common:retry")}
        </Button>
      </Frame>
    );

  const details = query.data.data;
  const mine = viewer.email === details.email;

  return (
    <Frame>
      <header className="grid gap-2">
        <h1 className="font-display text-[1.75rem] leading-tight font-semibold text-balance">
          {t("invitation:title", {
            name: details.full_name.split(" ")[0] ?? "",
            organization: details.organization_name,
          })}
        </h1>
        <p className="text-muted-foreground">
          {t(details.account_exists ? "invitation:existingIntro" : "invitation:intro")}
        </p>
      </header>
      <Offer details={details} />

      {viewer.email && !mine ? (
        <OtherSession
          email={details.email}
          pending={logout.isPending}
          onLogout={() => logout.mutate()}
        />
      ) : mine ? (
        <Button size="lg" loading={accept.isPending} onClick={() => join({})}>
          {t("invitation:join")}
        </Button>
      ) : details.account_exists ? (
        <SignIn email={details.email} />
      ) : (
        <NewAccount
          details={details}
          pending={accept.isPending}
          rejection={isBreached(accept.error) ? problemText(accept.error, t) : undefined}
          onEdit={() => accept.reset()}
          onSubmit={join}
        />
      )}

      {/* "Sign in to accept" no longer applies once they have. */}
      {accept.isError && !isBreached(accept.error) && !(mine && isAccountExists(accept.error)) ? (
        <Failure>{problemText(accept.error, t)}</Failure>
      ) : null}
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["common", "invitation"]);
  return (
    <div className="flex min-h-svh flex-col items-center gap-6 bg-sidebar px-4 pt-8 pb-12">
      <div className="flex items-center gap-2.5">
        <CeibaMark className="size-7" />
        <span className="font-display text-xl font-bold">{t("common:appName")}</span>
      </div>
      <main className="grid w-full max-w-130 gap-5 rounded-2xl border bg-card p-5 sm:p-8">
        {children}
      </main>
      <p className="text-center text-[0.8125rem] text-muted-foreground">
        {t("invitation:byMistake")}
      </p>
    </div>
  );
}

const Failure = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="text-sm font-medium text-destructive">
    {children}
  </p>
);

type Details = NonNullable<ReturnType<typeof useInvitationQuery>["data"]>["data"];

function Offer({ details }: { details: Details }) {
  const { t } = useTranslation(["invitation", "team"]);
  const role = translator(t)(`team:roles.${details.role_key}`);
  const place =
    [details.company_name, details.branch_name].filter(Boolean).join(", ") ||
    t("invitation:wholeOrganization");
  const rows = [
    [t("invitation:role"), role],
    [t("invitation:place"), place],
    [t("invitation:invitedBy"), details.invited_by ?? t("invitation:ceibaTeam")],
    [
      t("invitation:expires"),
      formatDate(details.expires_at, Intl.DateTimeFormat().resolvedOptions().timeZone),
    ],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted px-4 py-3.5 text-sm">
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt className="text-xs text-muted-foreground">{term}</dt>
          <dd className="mt-0.5 font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface OtherSessionProps {
  email: string;
  pending: boolean;
  onLogout(): void;
}

function OtherSession({ email, pending, onLogout }: OtherSessionProps) {
  const { t } = useTranslation("invitation");
  return (
    <div className="grid gap-3">
      <p role="status">{t("otherSession", { email })}</p>
      <Button type="button" loading={pending} onClick={onLogout}>
        {t("logout")}
      </Button>
    </div>
  );
}

function SignIn({ email }: { email: string }) {
  const { t } = useTranslation(["invitation", "auth", "errors"]);
  const login = useLoginMutation();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState<PendingSignIn>();
  const [expired, setExpired] = useState(false);
  const id = useId();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setExpired(false);
    login.mutate({ email, password }, { onSuccess: (answer) => setPending(pendingSignIn(answer)) });
  };

  const backToPassword = (timedOut: boolean) => {
    setPassword("");
    setPending(undefined);
    setExpired(timedOut);
  };

  if (pending)
    return (
      <SecondStep
        pending={pending}
        onDone={(session) => queryClient.setQueryData(queryKeys.session, session)}
        onExpired={() => backToPassword(true)}
        onLeave={() => backToPassword(false)}
      />
    );

  return (
    <form onSubmit={submit} className="grid gap-4">
      {expired ? <p role="status">{t("auth:login.expiredStep")}</p> : null}
      <ReadonlyEmail email={email} />
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{t("invitation:password")}</Label>
        <Input
          id={id}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      {login.isError ? <Failure>{describeError(login.error, t)}</Failure> : null}
      <Button type="submit" size="lg" loading={login.isPending}>
        {t("invitation:signIn")}
      </Button>
    </form>
  );
}

function ReadonlyEmail({ email }: { email: string }) {
  const { t } = useTranslation("invitation");
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{t("email")}</Label>
      <Input
        id={id}
        type="email"
        autoComplete="username"
        value={email}
        readOnly
        className="bg-muted text-muted-foreground"
      />
    </div>
  );
}

interface NewAccountProps {
  details: Details;
  pending: boolean;
  rejection?: string;
  onEdit(): void;
  onSubmit(body: { full_name: string; password: string; privacy_accepted: boolean }): void;
}

function NewAccount({ details, pending, rejection, onEdit, onSubmit }: NewAccountProps) {
  const { t } = useTranslation("invitation");
  const [name, setName] = useState(details.full_name);
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [reading, setReading] = useState(false);
  const ids = { name: useId(), accepted: useId() };
  const nameMissing = attempted && !name.trim();
  const short = attempted && password.length < MINIMUM_PASSWORD;

  const ready = !!name.trim() && password.length >= MINIMUM_PASSWORD && accepted;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (!ready) return;
    onSubmit({ full_name: name.trim(), password, privacy_accepted: true });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <ReadonlyEmail email={details.email} />
      <div className="grid gap-1.5">
        <Label htmlFor={ids.name}>{t("fullName")}</Label>
        <Input
          id={ids.name}
          autoComplete="name"
          value={name}
          aria-invalid={nameMissing}
          onChange={(event) => setName(event.target.value)}
        />
        {nameMissing ? <Failure>{t("fullNameRequired")}</Failure> : null}
      </div>
      <PasswordField
        value={password}
        invalid={short}
        rejection={rejection}
        onChange={(value) => {
          if (rejection) onEdit();
          setPassword(value);
        }}
      />
      <div className="grid gap-1.5">
        <div className="flex items-start gap-2.5">
          <Checkbox
            id={ids.accepted}
            checked={accepted}
            onCheckedChange={(checked) => setAccepted(checked === true)}
          />
          <Label htmlFor={ids.accepted} className="block leading-relaxed font-normal">
            {t("acceptStart")}{" "}
            <button
              type="button"
              className="font-medium text-primary underline underline-offset-2"
              onClick={() => setReading(true)}
            >
              {t("noticeLink")}
            </button>
            {t("acceptEnd")}
          </Label>
        </div>
        {attempted && !accepted ? <Failure>{t("acceptRequired")}</Failure> : null}
      </div>
      <PrivacyNotice open={reading} onOpenChange={setReading} />
      <Button
        type="submit"
        size="lg"
        loading={pending}
        aria-disabled={!ready}
        className={cn(!ready && "bg-muted text-muted-foreground hover:bg-muted")}
      >
        {t("create")}
      </Button>
    </form>
  );
}

function Problem({ kind }: { kind: (typeof PROBLEMS)[keyof typeof PROBLEMS] }) {
  const { t } = useTranslation("invitation");
  const text = translator(t);
  // The heading takes focus so that a screen reader hears what happened after submitting.
  const [heading, setHeading] = useState<HTMLHeadingElement | null>(null);
  useEffect(() => heading?.focus(), [heading]);
  const Icon = kind === "expired" ? Clock : Ban;
  return (
    <Frame>
      <span
        aria-hidden="true"
        className={cn(
          "grid size-12 place-items-center rounded-full",
          kind === "expired"
            ? "bg-warning text-warning-foreground"
            : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-6" />
      </span>
      <h1 ref={setHeading} tabIndex={-1} className="font-display text-[1.75rem] font-semibold">
        {text(`problem.${kind}.title`)}
      </h1>
      <p className="text-muted-foreground">{text(`problem.${kind}.body`)}</p>
      <Link to="/login" className={buttonVariants({ variant: "outline" })}>
        {t("goToLogin")}
      </Link>
    </Frame>
  );
}
