module Customers
  # Imports a company's customers from a CSV, one person per normalized phone.
  #
  # Duplicates (same phone in the company): `skip` leaves the existing customer untouched, archived or not. `update` writes
  # the row's non-empty cells over an active customer, and restores an archived one with the row's data (email and notes
  # the row does not bring are cleared: the number may belong to someone else now).
  #
  # Consent to reminders (`consentimiento_recordatorios`: whatsapp, correo or ambos, with `fuente_consentimiento`) is read
  # at preview, so a malformed one is a row error before anyone confirms, but it is recorded only when the confirmer
  # declared holding its evidence (`consent`). It goes through the recorder another pack registers with
  # `record_consent_with`, as this pack cannot depend on the one that keeps consents. What a declared row asked for and
  # did not happen is a notice on the row: `not_recorded_skipped` (skip leaves the existing customer untouched, consent
  # included), `email_missing` on `correo` (the customer ends with no email: the other channels are recorded) and
  # `previously_withdrawn` (a file never grants again a channel the customer withdrew).
  class Importer < Imports::Importer
    STORE = Rails.application.config.x.customers

    # `recorder.call(company_id:, customer_id:, channels:, evidence:)` returns the `granted` and `refused` channels.
    def self.record_consent_with(recorder)
      raise ArgumentError, "record_consent_with needs an object that responds to call" unless recorder.respond_to?(:call)

      STORE.import_consent_recorder = recorder
    end

    COLUMNS = {
      "nombre" => :full_name, "telefono" => :phone_e164, "correo" => :email, "notas" => :notes,
      "consentimiento_recordatorios" => :consent_channels, "fuente_consentimiento" => :consent_source
    }.freeze
    REQUIRED = %w[nombre telefono].freeze
    DUPLICATE_MODES = %w[skip update].freeze
    CONSENT_COLUMNS = %w[consentimiento_recordatorios fuente_consentimiento].freeze
    CONSENT_VALUES = { "whatsapp" => %w[whatsapp], "correo" => %w[email], "ambos" => %w[whatsapp email] }.freeze
    MAX_LENGTHS = { full_name: 200, email: 254, notes: 2000 }.freeze
    CONSENT_SOURCE_MAX = 200

    def duplicate_column = "telefono"

    def warnings(headers) = headers.intersect?(CONSENT_COLUMNS) ? [ CONSENT_WARNING ] : []

    def validate(cells)
      attributes = {
        full_name: cells["nombre"].presence&.strip,
        phone_e164: Phone.normalize(cells["telefono"], region: Customer.region),
        email: cells["correo"].presence&.strip&.downcase,
        notes: cells["notas"].presence
      }
      errors = errors_of(cells, attributes)
      consent = consent_of(cells, errors)
      [ consent ? attributes.merge(consent:) : attributes, errors ]
    end

    def apply(attributes, mode:)
      declared = attributes[:consent] if consent
      outcome, customer = write(attributes.except(:consent), mode:)
      return outcome unless declared
      # A skipped existing customer must stay untouched, consent included: the row says it was not recorded.
      return Imports::AppliedRow.new(status: outcome, notices: { "consentimiento_recordatorios" => "not_recorded_skipped" }) unless customer

      # Email is reachable with the email the customer ends up with, which `update` may keep from before.
      channels = declared[:channels].select { |channel| channel != "email" || customer.email.present? }
      result = grant_consent(customer, channels, declared[:source]) if channels.any?
      outcome = :updated if outcome == :skipped && result&.granted&.any?
      notices = {}
      notices["correo"] = "email_missing" if channels.size < declared[:channels].size
      notices["consentimiento_recordatorios"] = "previously_withdrawn" if result&.refused&.any?
      notices.empty? ? outcome : Imports::AppliedRow.new(status: outcome, notices:)
    end

    private

    # [outcome, the customer the row ended in] (nil when the row was skipped and nothing about it may change).
    def write(attributes, mode:)
      existing = Customer.where(company_id:).find_by(phone_e164: attributes[:phone_e164])
      return create(attributes, mode:) unless existing
      return [ :skipped, nil ] if mode == "skip"
      return restore(existing, attributes) if existing.archived?

      Update.call(customer: existing, attributes: attributes.compact.except(:phone_e164))
      [ existing.saved_changes.any? ? :updated : :skipped, existing ]
    end

    def errors_of(cells, attributes)
      errors = {}
      errors["nombre"] = "blank" if attributes[:full_name].blank?
      errors["telefono"] = cells["telefono"].blank? ? "blank" : "invalid" unless attributes[:phone_e164]
      errors["correo"] = "invalid" if attributes[:email] && !attributes[:email].match?(URI::MailTo::EMAIL_REGEXP)
      MAX_LENGTHS.each do |attribute, max|
        errors[COLUMNS.key(attribute)] ||= "too_long" if attributes[attribute].to_s.length > max
      end
      errors
    end

    # { channels:, source: } for a row that grants consent, nil for one that does not or whose consent is malformed (its
    # error goes into `errors`).
    def consent_of(cells, errors)
      value = squish(cells["consentimiento_recordatorios"]).downcase
      return if value.empty?

      channels = CONSENT_VALUES[value]
      source = squish(cells["fuente_consentimiento"])
      error = consent_error(channels, source)
      return { channels:, source: } unless error

      errors.store(*error)
      nil
    end

    # Spreadsheets pad cells with non-breaking spaces, which String#strip keeps.
    def squish(cell) = cell.to_s.gsub(/\A[[:space:]]+|[[:space:]]+\z/, "")

    def consent_error(channels, source)
      return [ "consentimiento_recordatorios", "invalid" ] unless channels
      return [ "fuente_consentimiento", "blank" ] if source.empty?

      [ "fuente_consentimiento", "too_long" ] if source.length > CONSENT_SOURCE_MAX
    end

    # A competitor (another batch row, the booking page) can take the phone between the lookup and the insert: the loser
    # applies the same rule to the winner's row instead of failing.
    def create(attributes, mode:)
      [ :created, Persist.call(Customer.new(attributes.merge(company_id:)), action: "customer.created") ]
    rescue ActiveRecord::RecordInvalid => error
      raise unless error.record.errors.of_kind?(:phone_e164, :taken) && Customer.where(company_id:).exists?(phone_e164: attributes[:phone_e164])

      write(attributes, mode:)
    end

    def restore(customer, attributes)
      Restore.call(customer, full_name: attributes[:full_name], email: attributes[:email], notes: attributes[:notes])
      [ :restored, customer ]
    end

    # The recorder's result (`granted` and `refused` channels). Only after the customer exists and is active: the
    # recorder refuses an archived one.
    def grant_consent(customer, channels, source)
      recorder.call(company_id:, customer_id: customer.id, channels:,
                    evidence: { import_batch_id: consent.import_batch_id, actor_id: consent.declared_by_id, declared_source: source })
    end

    def recorder
      STORE.import_consent_recorder or raise ArgumentError, "no recorder is registered for imported consent"
    end
  end
end
