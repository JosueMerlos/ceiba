module Customers
  # Archives a customer: the row stays (its history belongs to the company) but it leaves the active listings.
  # Archiving an archived customer changes nothing.
  #
  # `after_archive` hooks let other packs react without this one depending on them (notifications withdraws the
  # customer's consents). They run in the archive's own savepoint with `customer_id:` and `company_id:`: a raising hook
  # undoes the archive. Registering under an existing key replaces that hook, so `config.to_prepare` stays idempotent.
  module Archive
    STORE = Rails.application.config.x.customers

    module_function

    def call(customer:)
      return customer if customer.archived?

      ApplicationRecord.transaction(requires_new: true) do
        customer.archived_at = Time.current
        Persist.call(customer, action: "customer.archived")
        hooks.each_value { |hook| hook.call(customer_id: customer.id, company_id: customer.company_id) }
      end
      customer
    rescue StandardError
      # The savepoint rolled the archive back: the object must not keep saying it is archived.
      customer.archived_at = nil
      customer.clear_attribute_changes([ :archived_at ])
      raise
    end

    def after_archive(callable, key:)
      raise ArgumentError, "after_archive needs an object that responds to call" unless callable.respond_to?(:call)

      STORE.archive_hooks = hooks.merge(key => callable)
    end

    def hooks = STORE.archive_hooks || {}
  end
end
