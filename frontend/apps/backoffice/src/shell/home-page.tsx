import { usePlatformSessionQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { PageHeader } from "@ceiba/ui";
import { TOOLS } from "./tools";

export function HomePage() {
  const { t } = useTranslation("backoffice");
  const staff = usePlatformSessionQuery().data?.data.staff;

  return (
    <>
      <PageHeader
        title={t("shell.greeting", { name: staff?.full_name ?? "" })}
        description={t("shell.intro")}
      />
      <ul className="grid max-w-2xl gap-3 sm:grid-cols-2">
        {TOOLS.map(({ key, href, icon: Icon }) => (
          <li key={key}>
            <a
              href={href}
              className="grid h-full content-start gap-2 rounded-xl border p-4 transition-colors hover:border-primary hover:bg-accent"
            >
              <Icon aria-hidden="true" className="size-5 text-primary" />
              <span className="font-semibold">{t(`shell.${key}`)}</span>
              <span className="text-sm text-muted-foreground">{t(`shell.${key}Help`)}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
