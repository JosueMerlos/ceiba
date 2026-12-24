import { useTranslation } from "@ceiba/i18n";
import { CeibaMark, buttonVariants, cn } from "@ceiba/ui";
import { Clock } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { Link } from "react-router";

export function ResetCard({ children }: { children: ReactNode }) {
  const { t } = useTranslation("common");
  return (
    <div className="flex min-h-svh flex-col items-center gap-6 bg-sidebar px-4 pt-8 pb-12">
      <div className="flex items-center gap-2.5">
        <CeibaMark className="size-7" />
        <span className="font-display text-xl font-bold">{t("appName")}</span>
      </div>
      <main className="grid w-full max-w-120 gap-5 rounded-2xl border bg-card p-5 sm:p-8">
        {children}
      </main>
    </div>
  );
}

export function Title({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="grid gap-2">
      <h1 className="font-display text-[1.75rem] leading-tight font-semibold">{title}</h1>
      {children ? <p className="text-muted-foreground">{children}</p> : null}
    </header>
  );
}

export function Badge({
  icon: Icon,
  warning,
}: {
  icon: ComponentType<{ className?: string }>;
  warning?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-12 place-items-center rounded-full",
        warning ? "bg-warning text-warning-foreground" : "bg-accent text-primary",
      )}
    >
      <Icon className="size-6" />
    </span>
  );
}

export function BackToSignIn() {
  const { t } = useTranslation("signIn");
  return (
    <Link
      to="/login"
      className="inline-flex min-h-11 items-center justify-self-start font-bold text-primary"
    >
      {t("reset.back")}
    </Link>
  );
}

export function UnusableLink() {
  const { t } = useTranslation("signIn");
  return (
    <ResetCard>
      <Badge icon={Clock} warning />
      <Title title={t("reset.unusable.title")}>{t("reset.unusable.body")}</Title>
      <Link to="/restablecer/solicitar" className={buttonVariants({ size: "lg" })}>
        {t("reset.unusable.another")}
      </Link>
      <BackToSignIn />
    </ResetCard>
  );
}
