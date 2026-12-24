module Api
  module V1
    module Access
      # Invitations of the route's organization. They are organization routes, but the permission is held where the role
      # is given, so each action authorizes that destination.
      class InvitationsController < ::Api::BaseController
        FIELDS = { email: String, full_name: String, role_key: String, company_id: String, branch_id: String }.freeze

        reject_support_mode!

        def create
          attributes = typed_params(FIELDS)
          authorize destination_scope(attributes[:company_id], attributes[:branch_id]), :create?, policy_class: ::Access::InvitationPolicy
          invitation = ::Access::Invitations::Invite.call(inviter:, **FIELDS.keys.index_with(nil), **attributes)
          render_invitation(invitation, status: :created)
        end

        def resend
          authorize_existing
          render_invitation(::Access::Invitations::Resend.call(inviter:, invitation_id: params[:id]))
        end

        def destroy
          authorize_existing
          ::Access::Invitations::Revoke.call(inviter:, invitation_id: params[:id])
          head :no_content
        end

        private

        def inviter = ::Access::Invitations::Inviter.user(Current.principal.id)

        def authorize_existing
          invitation = ::Access::Invitation.find(params[:id])
          ensure_visible!(invitation)
          authorize destination_scope(invitation.company_id, invitation.branch_id), :"#{action_name}?", policy_class: ::Access::InvitationPolicy
        end

        # What the member listing would not show does not exist, rather than being forbidden.
        def ensure_visible!(invitation)
          reach = Current.principal.reach("platform.membership.read")
          return if reach.organization? || reach.branch_ids.include?(invitation.branch_id) || reach.company_ids.include?(invitation.company_id)

          raise ActiveRecord::RecordNotFound, "No se encontró la invitación"
        end

        # An unknown branch or company is left to the service, which names the field; for someone without the permission
        # on the whole organization it is a 403 like any other place.
        def destination_scope(company_id, branch_id)
          organization_id = Current.context.organization.id
          branch_company_id = ::Tenancy::Directory.branch_company_id(branch_id) if branch_id
          return ::Access::Scope.branch(organization_id:, company_id: branch_company_id, branch_id:) if branch_company_id
          return ::Access::Scope.company(organization_id:, company_id:) if company_id

          ::Access::Scope.organization(organization_id)
        end

        def render_invitation(invitation, status: :ok)
          render json: { data: ::Access::InvitationSerializer.new(invitation).serializable_hash }, status:
        end
      end
    end
  end
end
