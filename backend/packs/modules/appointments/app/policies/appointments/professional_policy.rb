module Appointments
  # Professionals are company records: reading is asked at the company's scope (branch roles pass through from_descendants)
  # and writing needs the company-level manage permission. Seen from a branch, a person also reads their OWN profile with the
  # own-profile permission, when the record is linked to their user and assigned to that branch.
  class ProfessionalPolicy < Access::BasePolicy
    def index? = can?("appointments.professional.read", context_scope(:company))
    def show? = can?("appointments.professional.read", context_scope(:company))
    def create? = can?("appointments.professional.manage", context_scope(:company))
    def update? = can?("appointments.professional.manage", context_scope(:company))
    def destroy? = can?("appointments.professional.manage", context_scope(:company))
    def restore? = destroy?
    # The contact is personal data: only who manages the company's professionals reads it.
    def contact? = can?("appointments.professional.manage", context_scope(:company))

    def show_in_branch? = can?("appointments.professional.read", context_scope(:branch)) || own_profile?

    private

    def own_profile?
      can?("appointments.professional.read_own", context_scope(:branch)) &&
        record.own_in_branch?(user_id: principal.id, branch_id: Current.context.branch.id)
    end

    class Scope < Access::BasePolicy::Scope
      def resolve = principal.can?("appointments.professional.read", context_scope(:company)) ? scope : scope.none
    end
  end
end
