module Tenancy
  # Suspends and reactivates an organization. The row is locked, so two operators at once leave a single change. What must
  # happen with a change (the audit event) plugs in with `after_change`, inside its transaction and tenant context:
  # tenancy cannot call audit, which depends on it.
  class ChangeOrganizationStatus
    MAX_REASON_LENGTH = 500

    Result = Data.define(:organization, :changed)
    Change = Data.define(:organization, :from, :to, :reason)

    # Kept in the application config for the same reason as the provisioning hooks: the class reloads in development.
    STORE = Rails.application.config.x.tenancy

    class << self
      def suspend(organization_id:, reason:)
        reason = reason.to_s.strip
        raise SuspensionInvalid unless reason.length.between?(1, MAX_REASON_LENGTH)

        new(organization_id:, to: "suspended", reason:).call
      end

      def reactivate(organization_id:) = new(organization_id:, to: "active", reason: nil).call

      # Registering again under the same key replaces the hook.
      def after_change(callable, key:)
        STORE.status_change_hooks = (STORE.status_change_hooks || {}).merge(key => callable).freeze
      end

      def hooks = (STORE.status_change_hooks || {}).values
    end

    def initialize(organization_id:, to:, reason:)
      @organization_id = organization_id
      @to = to
      @reason = reason
    end

    def call
      ApplicationRecord.transaction(requires_new: true) do
        organization = Organization.lock.find(@organization_id)
        next Result.new(organization:, changed: false) if organization.status == @to

        Tenancy.with_context(organization:) { change(organization) }
        Result.new(organization:, changed: true)
      end
    end

    private

    def change(organization)
      from = organization.status
      organization.update!(status: @to)
      change = Change.new(organization:, from:, to: @to, reason: @reason)
      self.class.hooks.each { |hook| hook.call(change) }
    end
  end
end
