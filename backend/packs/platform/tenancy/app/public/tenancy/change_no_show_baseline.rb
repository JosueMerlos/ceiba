module Tenancy
  # Records, changes or removes the no-show percentage a business declared from before it joined. What must happen with a
  # change (the audit event) plugs in with `after_change`, inside its transaction and tenant context.
  class ChangeNoShowBaseline
    Result = Data.define(:organization, :changed)
    Change = Data.define(:organization, :from, :to)

    # Kept in the application config for the same reason as the provisioning hooks: the class reloads in development.
    STORE = Rails.application.config.x.tenancy

    class << self
      # `percent: nil` removes it.
      def call(organization_id:, percent:) = new(organization_id:, percent:).call

      # Registering again under the same key replaces the hook.
      def after_change(callable, key:)
        STORE.baseline_change_hooks = (STORE.baseline_change_hooks || {}).merge(key => callable).freeze
      end

      def hooks = (STORE.baseline_change_hooks || {}).values
    end

    def initialize(organization_id:, percent:)
      @organization_id = organization_id
      @percent = percent
    end

    def call
      raise NoShowBaselineInvalid unless @percent.nil? || (@percent.is_a?(Integer) && @percent.between?(0, 100))

      ApplicationRecord.transaction(requires_new: true) do
        organization = LockOrganization.call(@organization_id)
        raise ActiveRecord::RecordNotFound unless organization.active?
        next Result.new(organization:, changed: false) if organization.baseline_no_show_percent == @percent

        Tenancy.with_context(organization:) { change(organization) }
        Result.new(organization:, changed: true)
      end
    end

    private

    def change(organization)
      from = organization.baseline_no_show_percent
      organization.update!(baseline_no_show_percent: @percent)
      change = Change.new(organization:, from:, to: @percent)
      self.class.hooks.each { |hook| hook.call(change) }
    end
  end
end
