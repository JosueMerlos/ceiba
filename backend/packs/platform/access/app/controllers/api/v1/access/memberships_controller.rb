module Api
  module V1
    module Access
      # One access of a person. What the member listing would not show does not exist, rather than being forbidden.
      class MembershipsController < ::Api::BaseController
        include DestinationScope

        FIELDS = { role_key: String, company_id: String, branch_id: String }.freeze

        reject_support_mode!
        before_action :authorize_membership

        def update
          attributes = FIELDS.keys.index_with(nil).merge(typed_params(FIELDS))
          membership = ::Access::Team::ChangeRole.call(actor_id: Current.principal.id, membership_id: params[:id], **attributes)
          render json: { data: { id: membership.id, role_key: membership.role.key, scope_level: membership.scope_level,
                                 company_id: membership.company_id, branch_id: membership.branch_id } }
        end

        def destroy
          ::Access::Team::RemoveMember.call(actor_id: Current.principal.id, membership_id: params[:id])
          head :no_content
        end

        private

        def authorize_membership
          membership = ::Access::Membership.find(params[:id])
          unless Current.principal.reach("platform.membership.read").covers?(company_id: membership.company_id, branch_id: membership.branch_id)
            raise ActiveRecord::RecordNotFound, "No se encontró el acceso"
          end

          authorize destination_scope(membership.company_id, membership.branch_id), :"#{action_name}?", policy_class: ::Access::MembershipPolicy
        end
      end
    end
  end
end
