module Api
  module V1
    module Access
      class OwnershipTransfersController < ::Api::BaseController
        include ::Api::UserTotpThrottle

        reject_support_mode!
        throttle_user_totp only: :create

        def create
          authorize ::Access::Scope.organization(Current.context.organization.id), :transfer?, policy_class: ::Access::MembershipPolicy
          values = typed_params(user_id: String, organization_name: String, totp_code: String)
          ::Access::Team::TransferOwnership.call(
            actor_id: Current.principal.id, recipient_id: values[:user_id],
            organization_name: values[:organization_name], totp_code: values[:totp_code]
          )
          head :ok
        end
      end
    end
  end
end
