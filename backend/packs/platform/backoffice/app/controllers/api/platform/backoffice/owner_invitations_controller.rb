module Api
  module Platform
    module Backoffice
      # The operator resends or revokes the invitation to own an organization.
      class OwnerInvitationsController < ::Api::Platform::BaseController
        def resend
          ::Access::OwnerInvitations.resend(organization_id: params[:organization_id], operator_id: Current.principal.id)
          render json: { data: ::Backoffice::OrganizationDirectory.find!(params[:organization_id])[:owner_invitation] }
        end

        def destroy
          ::Access::OwnerInvitations.revoke(organization_id: params[:organization_id], operator_id: Current.principal.id)
          head :no_content
        end
      end
    end
  end
end
