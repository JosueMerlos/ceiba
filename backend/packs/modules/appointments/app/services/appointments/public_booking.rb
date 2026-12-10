module Appointments
  # A booking from the public page: the visitor's details become a customer (found by phone, never revealed nor overwritten) and
  # the slot is booked with `source = public_booking`. Must run inside a writable tenant context, with no principal.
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

    def initialize(company:, branch:, services:, professional:, starts_at:, customer:, notes:, now: Time.current)
      @company = company
      @branch = branch
      @services = services
      @professional = professional
      @starts_at = starts_at
      @full_name = customer[:full_name].to_s.gsub(SURROUNDING_SPACE, "")
      @phone = customer[:phone].to_s.strip
      @email = customer[:email].to_s.strip.presence
      @notes = notes
      @now = now
    end

    def call
      validate_request!
      # A savepoint of its own: whoever calls it inside a transaction still loses the new customer with the 409.
      ApplicationRecord.transaction(requires_new: true) do
        customer = find_or_create_customer
        Book.call(company: @company, branch: @branch, customer_id: customer.id, services: @services, professional: @professional,
                  starts_at: @starts_at, notes: @notes, source: "public_booking", actor: nil, now: @now)
      end
    end

    private

    # Every 422 is decided here, before the customer lookup, so none of them can depend on the phone.
    def validate_request!
      errors = [ name_error, phone_error, email_error ].compact +
               Book.request_errors(starts_at: @starts_at, notes: @notes, professional: @professional, now: @now)
      raise InvalidBooking, errors if errors.any?
    end

    # Should the model ever reject what the checks above let through, it only does so for some phones: answer as a closed door.
    def find_or_create_customer
      Customers::FindOrCreate.call(company_id: @company.id, full_name: @full_name, phone: @phone, email: @email)
    rescue ActiveRecord::RecordInvalid
      raise PublicAvailability::Closed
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
