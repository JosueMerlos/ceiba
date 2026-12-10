module Notifications
  # Records the reminders consent of an imported customer, per channel, as the customers importer asks when the batch's
  # confirmer declared holding its evidence. Returns the channels newly `granted` and those `refused`: a file never
  # grants again a channel whose latest consent someone withdrew (an older file must not overturn the withdrawal).
  # Withdrawn by archiving does not count: the archive is the business's decision, not the customer's. A withdrawal
  # recorded before an archive still counts after a restore, even if the number now belongs to someone else: refusing is
  # the safe side, and staff can record the new person's consent with its own evidence.
  # A channel already in force is left as is, with its original evidence.
  module ImportConsent
    PURPOSE = "appointment_reminders".freeze
    Result = Data.define(:granted, :refused)

    module_function

    def call(company_id:, customer_id:, channels:, evidence:)
      company = Tenancy::Directory.company!(company_id)
      latest = Consent.latest(company:, customer: customer_id, purpose: PURPOSE).index_by(&:channel)
      granted, refused = [], []
      channels.each do |channel|
        consent = latest[channel]
        next if consent&.current?
        next refused << channel if consent && consent.revoke_source != ArchiveHook::SOURCE

        Consent.grant(company:, customer: customer_id, purpose: PURPOSE, channel:, source: "import", evidence:)
        granted << channel
      end
      Result.new(granted:, refused:)
    end
  end
end
