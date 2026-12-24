module Api
  module V1
    module Access
      # Invitations of the route's organization. They are organization routes, but the permission is held where the role
      # is given, so each action authorizes that destination.
      class InvitationsController < ::Api::BaseController
        FIELDS = { email: String, full_name: String, role_key: String, company_id: String, branch_id: String }.freeze

        include DestinationScope

        include ::Api::ThrottledResponse

        reject_support_mode!
        # Each one sends a mail to an address the caller chooses. One counter per person, across organizations.
        rate_limit to: RateLimiting.limit(:invite_user), within: RateLimiting.period(:invite_user),
          by: -> { Current.principal.id }, with: -> { render_limited(:invite_user) },
          store: Rack::Attack.cache.store, scope: "invite_user", only: %i[create resend], if: -> { Rack::Attack.enabled }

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
          return if Current.principal.reach("platform.membership.read").covers?(company_id: invitation.company_id, branch_id: invitation.branch_id)

          raise ActiveRecord::RecordNotFound, "No se encontró la invitación"
        end

        def render_invitation(invitation, status: :ok)
          render json: { data: ::Access::InvitationSerializer.new(invitation).serializable_hash }, status:
        end
      end
    end
  end
end
