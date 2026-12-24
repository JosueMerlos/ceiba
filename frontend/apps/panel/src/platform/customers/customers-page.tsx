import { useTranslation } from "@ceiba/i18n";
import {
  Badge,
  Button,
  buttonVariants,
  Input,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from "@ceiba/ui";
import { FileUp, Lock, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ForbiddenPage } from "../errors/status-pages";
import { useCan } from "../permissions/can";
import { EmptyState } from "../ui/empty-state";
import { QueryBoundary } from "../ui/query-boundary";
import {
  flattenPages,
  useCreateCustomer,
  useCustomersQuery,
  type Customer,
  type CustomerInput,
} from "./api";
import { useSupportMode } from "../support-mode";
import { ContactValue } from "./contact-value";
import { ContextBranchGate } from "../context/context-branch-gate";
import { useContextBranch } from "../context/use-context-branch";
import { CustomerDialog } from "./customer-dialog";
import { PHONE_LIKE } from "./api";

const SEARCH_DELAY_MS = 250;

/** /customers: the company's customers, searched by name or phone, with creation in a modal. */
export function CustomersPage() {
  const { t } = useTranslation("customers");
  const can = useCan();
  const working = useContextBranch();
  const [creating, setCreating] = useState(false);
  if (!can("platform.customer.read")) return <ForbiddenPage />;

  const support = useSupportMode();
  return (
    <>
      <CustomersHeader onNew={working.branch ? () => setCreating(true) : undefined} />
      <ContextBranchGate what={t("branchScope")}>
        {(branch) => (
          <CustomersList branchId={branch.id} creating={creating} onCreatingChange={setCreating} />
        )}
      </ContextBranchGate>
      {support ? <p className="mt-4 text-sm text-muted-foreground">{t("support.footer")}</p> : null}
    </>
  );
}

function CustomersHeader({ onNew }: { onNew?(): void }) {
  const { t } = useTranslation("customers");
  const can = useCan();
  const support = useSupportMode();
  return (
    <PageHeader
      title={t("title")}
      description={t(support ? "support.description" : "description")}
      actions={
        <div className="flex flex-wrap gap-2">
          {support ? (
            <Badge variant="muted" className="h-(--button-height) gap-2 rounded-lg px-4 text-sm">
              <Lock aria-hidden="true" />
              {t("support.noCreate")}
            </Badge>
          ) : null}
          {can("platform.customer.import") ? (
            <Link to="/customers/import" className={buttonVariants({ variant: "outline" })}>
              <FileUp aria-hidden="true" />
              {t("import")}
            </Link>
          ) : null}
          {onNew && can("platform.customer.create") ? (
            <Button type="button" onClick={onNew}>
              <Plus aria-hidden="true" />
              {t("new")}
            </Button>
          ) : null}
        </div>
      }
    />
  );
}

interface CustomersListProps {
  branchId: string;
  creating: boolean;
  onCreatingChange(open: boolean): void;
}

function CustomersList({ branchId, creating, onCreatingChange }: CustomersListProps) {
  const { t } = useTranslation("customers");
  const can = useCan();
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const [searched, setSearched] = useState("");
  const support = useSupportMode();
  // Phones are masked in support and the API refuses to search them: say so instead of asking.
  const phoneInSupport = !!support && PHONE_LIKE.test(searched);
  const customers = useCustomersQuery(branchId, phoneInSupport ? "" : searched);
  const create = useCreateCustomer(branchId);

  useEffect(() => {
    const timer = setTimeout(() => setSearched(term.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [term]);

  async function createCustomer(values: CustomerInput) {
    const created = await create.mutateAsync(values);
    toast.success(t("created"));
    onCreatingChange(false);
    void navigate(`/customers/${created.data.id}`);
  }

  const canCreate = can("platform.customer.create");

  return (
    <>
      <div className="relative mb-4 max-w-sm">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t(support ? "support.searchLabel" : "searchLabel")}
          placeholder={t(support ? "support.searchPlaceholder" : "searchPlaceholder")}
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          className="pl-9"
        />
      </div>

      {phoneInSupport ? (
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          {t("support.noPhoneSearch")}
        </p>
      ) : null}

      <QueryBoundary
        query={customers}
        isEmpty={(data) => flattenPages(data).length === 0}
        empty={
          searched ? (
            <p className="py-10 text-center text-muted-foreground">
              {t("noMatches", { term: searched })}
            </p>
          ) : (
            <EmptyState
              title={t("empty.title")}
              description={canCreate ? t("empty.description") : t("empty.readOnlyDescription")}
              action={
                canCreate ? { label: t("new"), onClick: () => onCreatingChange(true) } : undefined
              }
            >
              {can("platform.customer.import") ? (
                <Link to="/customers/import" className={buttonVariants({ variant: "outline" })}>
                  {t("import")}
                </Link>
              ) : null}
            </EmptyState>
          )
        }
      >
        {(data) => (
          <>
            <CustomersTable customers={flattenPages(data)} />
            {customers.hasNextPage ? (
              <Button
                type="button"
                variant="outline"
                className="mt-4"
                disabled={customers.isFetchingNextPage}
                onClick={() => void customers.fetchNextPage()}
              >
                {t("loadMore")}
              </Button>
            ) : null}
          </>
        )}
      </QueryBoundary>

      <CustomerDialog
        open={creating}
        onOpenChange={onCreatingChange}
        title={t("panelNewTitle")}
        pending={create.isPending}
        onSubmit={(values) => createCustomer(values as CustomerInput)}
      />
    </>
  );
}

function CustomersTable({ customers }: { customers: readonly Customer[] }) {
  const { t } = useTranslation("customers");
  return (
    // Folded columns fit a phone: no minimum width to scroll sideways.
    <Table className="min-w-0">
      <TableHeader>
        <TableRow className="border-b">
          <TableHead>{t("columns.name")}</TableHead>
          <TableHead className="hidden sm:table-cell">{t("columns.phone")}</TableHead>
          <TableHead className="hidden sm:table-cell">{t("columns.email")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {customers.map((customer) => (
          <TableRow key={customer.id}>
            <TableCell className="font-medium">
              <Link to={`/customers/${customer.id}`} className="hover:underline">
                {customer.full_name}
              </Link>
              {/* At phone width the phone column folds under the name. */}
              <span className="block font-normal text-muted-foreground tabular-nums sm:hidden">
                <ContactValue
                  customerId={customer.id}
                  field="phone_e164"
                  value={customer.phone_e164}
                />
              </span>
            </TableCell>
            <TableCell className="hidden whitespace-nowrap tabular-nums sm:table-cell">
              <ContactValue
                customerId={customer.id}
                field="phone_e164"
                value={customer.phone_e164}
              />
            </TableCell>
            <TableCell className="hidden text-muted-foreground sm:table-cell">
              <ContactValue customerId={customer.id} field="email" value={customer.email ?? ""} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
