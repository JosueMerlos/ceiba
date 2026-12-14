module Appointments
  # A booking from the public page: the visitor's details become a customer (found by phone, never revealed nor overwritten) and
  # the slot is booked with `source = public_booking`. Must run inside a writable tenant context, with no principal. Each
  # reminder channel the visitor ticked is recorded as their consent, with the request's evidence, in the same transaction.
  #
  # The visitor's details are checked BEFORE the customer is looked up, at least as strictly as the customer model: a value the
  # model would reject only for a new phone would answer 422 for a new number and 201 for a known one, telling an anonymous
  # caller who is already a customer. Everything shares one transaction, so a lost race (409) leaves no new customer behind.
  class PublicBooking
    NAME_LENGTH = (2..120)
    EMAIL_MAX_LENGTH = 254
    # Unicode whitespace too: the customer model's presence check treats a no-break space as blank.
    SURROUNDING_SPACE = /\A[[:space:]]+|[[:space:]]+\z/

    def self.call(...) = new(...).call

    REMINDERS_PURPOSE = "appointment_reminders"

    def initialize(company:, branch:, services:, professional:, starts_at:, customer:, notes:, reminders: {}, evidence: {}, now: Time.current)
      @company = company
      @branch = branch
      @services = services
      @professional = professional
      @starts_at = starts_at
      @full_name = customer[:full_name].to_s.gsub(SURROUNDING_SPACE, "")
      @phone = customer[:phone].to_s.strip
      @email = customer[:email].to_s.strip.presence
      @notes = notes
      @reminders = %i[whatsapp email].select { reminders[it] }
      @evidence = evidence
      @now = now
    end

    def call
      validate_request!
      # A savepoint of its own: whoever calls it inside a transaction still loses the new customer with the 409.
      ApplicationRecord.transaction(requires_new: true) do
        customer = find_or_create_customer
        appointment = Book.call(company: @company, branch: @branch, customer_id: customer.id, services: @services, professional: @professional,
                                starts_at: @starts_at, notes: @notes, source: "public_booking", actor: nil, now: @now)
        grant_reminders(customer)
        ReminderDispatch.record_confirmation!(appointment, email_given: email_given?(customer))
        appointment
      end
    end

    private

    # Every 422 is decided here, before the customer lookup, so none of them can depend on the phone.
    def validate_request!
      errors = [ name_error, phone_error, email_error, reminders_error ].compact +
               Book.request_errors(starts_at: @starts_at, notes: @notes, professional: @professional, now: @now)
      raise InvalidBooking, errors if errors.any?
    end

    # Should the model ever reject what the checks above let through, it only does so for some phones: answer as a closed door.
    def find_or_create_customer
      Customers::FindOrCreate.call(company_id: @company.id, full_name: @full_name, phone: @phone, email: @email)
    rescue ActiveRecord::RecordInvalid
      raise PublicAvailability::Closed
    end

    # Whoever knows a phone can book with it, so a ticked box never overturns what the customer or the staff withdrew, and
    # the email channel only covers the address the visitor wrote (a customer with another one keeps it). The answer is the
    # same either way. The stored email is only downcased on save, hence the case-insensitive comparison.
    def grant_reminders(customer)
      latest = Notifications::Consent.latest(company: @company, customer: customer.id, purpose: REMINDERS_PURPOSE).index_by(&:channel)
      @reminders.map(&:to_s).each do |channel|
        next if latest[channel]&.withdrawn_by_choice?
        next if channel == "email" && !customer.email.to_s.casecmp?(@email)

        Notifications::Consent.grant(company: @company, customer: customer.id, purpose: REMINDERS_PURPOSE, channel:,
                                     source: "public_booking", evidence: @evidence)
      end
    rescue ActiveRecord::RecordInvalid, Notifications::UnknownCustomer
      # Only some customers could make it fail: answer as a closed door, like the customer lookup.
      raise PublicAvailability::Closed
    end

    # The confirmation may use the customer's email only if the visitor typed that same address (the stored email is
    # downcased on save): a known phone must not send a booking email to an address its typer may not know.
    def email_given?(customer) = !@email.nil? && customer.email.to_s.casecmp?(@email)

    def reminders_error
      { field: :"reminders.email", code: :email_required } if @reminders.include?(:email) && @email.nil?
    end

    def name_error
      code = if @full_name.empty? then :blank
      elsif @full_name.length < NAME_LENGTH.min then :too_short
      elsif @full_name.length > NAME_LENGTH.max then :too_long
      end
      { field: :"customer.full_name", code: } if code
    end

    def phone_error
      return { field: :"customer.phone", code: :blank } if @phone.empty?

      { field: :"customer.phone", code: :invalid } unless Customers::Phone.normalize(@phone, region: Current.context.organization.country_code)
    end

    def email_error
      return unless @email
      return { field: :"customer.email", code: :too_long } if @email.length > EMAIL_MAX_LENGTH

      { field: :"customer.email", code: :invalid } unless URI::MailTo::EMAIL_REGEXP.match?(@email)
    end
  end
end
