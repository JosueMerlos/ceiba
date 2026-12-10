module Notifications
  # Records the reminders consent of an imported customer, per channel, as the customers importer asks when the batch's
  # confirmer declared holding its evidence. Returns whether any channel became newly in force (one already in force is
  # left as is, with its original evidence).
  module ImportConsent
    PURPOSE = "appointment_reminders".freeze

    module_function

    def call(company_id:, customer_id:, channels:, evidence:)
      company = Tenancy::Directory.company!(company_id)
      channels.map do |channel|
        next false if Consent.current(company:, customer: customer_id, purpose: PURPOSE, channel:)

        Consent.grant(company:, customer: customer_id, purpose: PURPOSE, channel:, source: "import", evidence:)
        true
      end.any?
    end
  end
end
