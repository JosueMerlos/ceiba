import { useTranslation } from "@ceiba/i18n";
import { useServicesQuery, type Branch } from "../api/catalog";
import { professionalOwnerApi } from "../api/owners";
import type { Professional } from "../api/professionals";
import { catalogStatusOf } from "../api/shared";
import type { RecordActions } from "../lib/catalog-record-actions";
import { CatalogRecordDetail } from "./catalog-record-detail";
import { OwnerBranchReadSections } from "./owner-sections";

interface ProfessionalDetailProps {
  professional: Professional;
  /** Id -> name of the branches the user can see. */
  branchNames: ReadonlyMap<string, string>;
  /** The context's branch: its hours and absences are shown when the professional works there. */
  workingBranch: Branch | null;
  onClose(): void;
  onReturnFocus(): void;
  /** "Edit" for whoever can write some section of the professional; empty for whoever only reads. */
  actions: RecordActions;
}

/** Read view of a professional; changes are made in the professional's modal, never here. */
export function ProfessionalDetail({
  professional,
  branchNames,
  workingBranch,
  onClose,
  onReturnFocus,
  actions,
}: ProfessionalDetailProps) {
  const { t } = useTranslation("appointments");
  const services = useServicesQuery("active");
  const serviceNames = (services.data?.data ?? [])
    .filter((service) => professional.service_ids.includes(service.id))
    .map((service) => service.name);
  const branches = professional.branch_ids.flatMap((id) => branchNames.get(id) ?? []);
  const worksHere = workingBranch !== null && professional.branch_ids.includes(workingBranch.id);
  const none = <span className="text-muted-foreground">—</span>;

  return (
    <CatalogRecordDetail
      title={professional.display_name}
      listTitle={t("catalog.professionals.title")}
      round
      onClose={onClose}
      actions={actions}
      onReturnFocus={onReturnFocus}
      subtitle={[
        t(`catalog.professionals.status.${catalogStatusOf(professional)}`),
        ...(worksHere ? [workingBranch.name] : []),
      ].join(" · ")}
      details={[
        {
          label: t("catalog.professionals.columns.branches"),
          value: branches.length > 0 ? branches.join(", ") : t("catalog.professionals.noBranches"),
          wide: true,
        },
        {
          label: t("catalog.professionals.columns.services"),
          value: serviceNames.length > 0 ? serviceNames.join(", ") : none,
          wide: true,
        },
      ]}
    >
      {worksHere ? (
        <OwnerBranchReadSections
          api={professionalOwnerApi}
          ownerId={professional.id}
          branch={workingBranch}
          ownerKind="professional"
        />
      ) : null}
    </CatalogRecordDetail>
  );
}
