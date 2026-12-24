module Access
  module ApiKeys
    # What creating and rotating share: both hand out a credential and have to hold the organization while they count.
    module Issue
      Issued = Data.define(:key, :token)

      module_function

      def locked(actor:)
        # Whoever leaves behind a credential that never expires has to have the second factor on.
        raise ::Identity::TotpNotEnrolled, "Active primero la verificación en dos pasos" unless ::Identity::UserTwoFactor.enabled?(actor.id)

        ApplicationRecord.transaction do
          Tenancy::LockOrganization.call(ActsAsTenant.current_tenant.id)
          yield
        end
      end

      def key!(actor:, name:, scopes:)
        generated = Token.generate
        key = ApiKey.create!(name:, scopes:, prefix: generated.prefix, token_digest: generated.digest, created_by_user_id: actor.id)

        Issued.new(key:, token: generated.token)
      end
    end
  end
end
