import { usePlatformLogoutMutation, usePlatformSessionQuery } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { AppLayout, Button, initials, NavItem } from "@ceiba/ui";
import { Building2, ChartColumn, LogOut } from "lucide-react";
import { useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { Brand } from "../auth/brand";
import { TOOLS } from "./tools";

export function StaffShell() {
  const { t } = useTranslation("backoffice");
  const staff = usePlatformSessionQuery().data?.data.staff;
  const [collapsed, setCollapsed] = useState(false);
  const { pathname } = useLocation();
  const inOrganizations = pathname.startsWith("/organizaciones");

  return (
    <AppLayout
      skipLinkLabel={t("shell.skipLink")}
      navigationLabel={t("shell.navigation")}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      collapseLabel={t("shell.collapse")}
      expandLabel={t("shell.expand")}
      brand={
        <Link
          to="/"
          aria-label={t("shell.goHome")}
          className="min-w-0 rounded-md focus-visible:outline-offset-4"
        >
          <Brand compact className="md:group-data-[collapsed=true]/frame:[&>span]:hidden" />
        </Link>
      }
      navigation={
        <>
          <NavItem
            asChild
            label={t("organizations.nav")}
            icon={<Building2 aria-hidden="true" />}
            aria-current={inOrganizations ? "page" : undefined}
          >
            <Link to="/organizaciones" />
          </NavItem>
          <NavItem
            asChild
            label={t("metricsNav")}
            icon={<ChartColumn aria-hidden="true" />}
            aria-current={pathname.startsWith("/metricas") ? "page" : undefined}
          >
            <Link to="/metricas" />
          </NavItem>
          <p className="self-center px-2.5 text-xs text-muted-foreground md:self-auto md:group-data-[collapsed=true]/frame:sr-only">
            {t("shell.section")}
          </p>
          {TOOLS.map(({ key, href, icon: Icon }) => (
            <NavItem
              key={key}
              href={href}
              label={t(`shell.${key}`)}
              icon={<Icon aria-hidden="true" />}
            />
          ))}
        </>
      }
      account={<Account name={staff?.full_name ?? ""} />}
    >
      <Outlet />
    </AppLayout>
  );
}

function Account({ name }: { name: string }) {
  const { t } = useTranslation("backoffice");
  const logout = usePlatformLogoutMutation();
  const navigate = useNavigate();

  return (
    <div className="flex items-center gap-2.5 px-1 md:flex-wrap md:group-data-[collapsed=true]/frame:justify-center">
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-full bg-highlight text-xs font-bold text-highlight-foreground"
      >
        {initials(name)}
      </span>
      <div className="grid min-w-0 flex-1 text-sm max-md:hidden md:group-data-[collapsed=true]/frame:hidden">
        <span className="truncate font-semibold">{name}</span>
        <span className="text-xs text-muted-foreground">{t("shell.role")}</span>
      </div>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("shell.logout")}
        className="text-muted-foreground md:w-full md:justify-start md:group-data-[collapsed=true]/frame:w-auto"
        loading={logout.isPending}
        onClick={() =>
          logout.mutate(undefined, {
            onSuccess: () => void navigate("/login", { replace: true }),
          })
        }
      >
        <LogOut aria-hidden="true" />
        <span className="max-md:sr-only md:group-data-[collapsed=true]/frame:sr-only">
          {t("shell.logout")}
        </span>
      </Button>
    </div>
  );
}
