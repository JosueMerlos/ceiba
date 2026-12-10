module Notifications
  # A customer's consent per purpose and channel (Ley 787). Granting and revoking publish
  # platform.customer_consent_changed.v1 and are audited by id, all inside the caller's transaction.
  #
  # Every method takes `company:` (responds to `id`) and `customer:` (the customer's id), and raises
  # Notifications::UnknownCustomer when the customer is not of that company. `grant` refuses an archived customer as a
  # validation error (base: archived), as editing one is.
  module Consent
    NOTICE_VERSION = "draft-1".freeze
    EVENT = "platform.customer_consent_changed.v1".freeze
    # The only evidence kept: who recorded it, from where, and the reference of what proves it. A free key could carry
    # personal data of anyone, so the rest is dropped.
    EVIDENCE_KEYS = %w[actor_id ip user_agent import_batch_id declared_source message_id].freeze

    module_function

    # Records the consent and returns its Notifications::ConsentRecord. With one already current it returns that one and
    # changes nothing. The email channel needs a customer with an email (ActiveRecord::RecordInvalid otherwise).
    def grant(company:, customer:, purpose:, channel:, source:, evidence: {}, notice_version: NOTICE_VERSION)
      contact = Recipients.find!(company:, customer:)
      attempts = 0
      begin
        existing = current_row(company, contact.id, purpose, channel)
        return ConsentRecord.from(existing) if existing

        consent = CustomerConsent.new(company_id: company.id, customer_id: contact.id, purpose:, channel:, source:, notice_version:,
                                      evidence: filtered(evidence), granted_at: Time.current)
        consent.errors.add(:base, :archived) if contact.archived
        consent.errors.add(:channel, :unreachable) if channel == "email" && contact.email.blank?
        raise ActiveRecord::RecordInvalid, consent if consent.errors.any?

        ApplicationRecord.transaction(requires_new: true) do
          consent.save!
          changed(consent, "granted", source)
        end
        ConsentRecord.from(consent)
      rescue ActiveRecord::RecordNotUnique
        # A concurrent grant won the unique index on current consents: the next attempt returns it. If it was revoked in
        # between, that attempt grants afresh; a violation that persists is not that race, so it propagates.
        attempts += 1
        retry if attempts < 2
        raise
      end
    end

    # Revokes the current consent and returns it, or nil (and does nothing) when there is none.
    def revoke(company:, customer:, purpose:, channel:, source:, evidence: {})
      contact = Recipients.find!(company:, customer:)
      consent = current_row(company, contact.id, purpose, channel)&.lock!
      return if consent.nil? || consent.revoked_at

      consent.update!(revoked_at: Time.current, revoke_source: source, revoke_evidence: filtered(evidence))
      changed(consent, "revoked", source)
      ConsentRecord.from(consent)
    end

    # The current consent for the purpose and channel, or nil.
    def current(company:, customer:, purpose:, channel:)
      contact = Recipients.find!(company:, customer:)
      current_row(company, contact.id, purpose, channel)&.then { |consent| ConsentRecord.from(consent) }
    end

    # Every consent of the customer, newest first: the evidence trail.
    def history(company:, customer:)
      contact = Recipients.find!(company:, customer:)
      CustomerConsent.where(company_id: company.id, customer_id: contact.id).order(granted_at: :desc, id: :desc).map { |consent| ConsentRecord.from(consent) }
    end

    # The newest consent of each purpose and channel, in force or withdrawn: what currently decides each channel.
    def latest(company:, customer:, purpose: nil)
      contact = Recipients.find!(company:, customer:)
      scope = CustomerConsent.where(company_id: company.id, customer_id: contact.id)
      scope = scope.where(purpose:) if purpose
      scope.select("DISTINCT ON (purpose, channel) consents.*").order(:purpose, :channel, granted_at: :desc, id: :desc)
           .map { |consent| ConsentRecord.from(consent) }
    end

    # One consent of THIS customer by id; ActiveRecord::RecordNotFound otherwise (another customer's included).
    def find(company:, customer:, id:)
      contact = Recipients.find!(company:, customer:)
      ConsentRecord.from(CustomerConsent.find_by!(company_id: company.id, customer_id: contact.id, id:))
    end

    def current_row(company, customer_id, purpose, channel)
      CustomerConsent.current.find_by(company_id: company.id, customer_id:, purpose:, channel:)
    end

    def filtered(evidence) = evidence.to_h.stringify_keys.slice(*EVIDENCE_KEYS)

    def changed(consent, change, source)
      Events.publish(EVENT, consent_id: consent.id, company_id: consent.company_id, customer_id: consent.customer_id, purpose: consent.purpose,
                            channel: consent.channel, change:, source:)
      Audit.record(action: "consent.#{change}", subject: consent, metadata: { purpose: consent.purpose, channel: consent.channel, source: })
    end
    private_class_method :current_row, :filtered, :changed
  end
end
