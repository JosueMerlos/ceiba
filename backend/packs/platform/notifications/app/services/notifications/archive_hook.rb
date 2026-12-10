module Notifications
  # Customers::Archive.after_archive hook: withdraws the customer's consents in force, with source `archive` and whoever
  # archived as evidence. The phone of an archived customer may later be restored for someone else, who must not inherit
  # them. A consent already withdrawn keeps its original withdrawal.
  module ArchiveHook
    KEY = :notifications_withdraw_consents
    SOURCE = "archive".freeze

    module_function

    def call(customer_id:, company_id:)
      company = Tenancy::Directory.company!(company_id)
      evidence = { actor_id: Current.principal&.id }.compact
      Consent.history(company:, customer: customer_id).select(&:current?).each do |consent|
        Consent.revoke(company:, customer: customer_id, purpose: consent.purpose, channel: consent.channel, source: SOURCE, evidence:)
      end
    end

    def register = Customers::Archive.after_archive(self, key: KEY)
  end
end
