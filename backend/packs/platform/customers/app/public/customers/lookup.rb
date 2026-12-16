module Customers
  # Questions other packs may ask about a customer. They receive no contact data: the only personal fields that leave are the
  # full name, for the agenda, and a masked contact hint, for the customer's own appointment page. Must run inside a tenant
  # context.
  module Lookup
    UUID = /\A\h{8}-\h{4}-\h{4}-\h{4}-\h{12}\z/
    VISIBLE_PHONE_DIGITS = 4

    # Enough for a customer to recognize their own contact on a page reached by a link that may be forwarded: the country
    # code and the last digits of the phone, and whether there is an email (never the address).
    ContactHint = Data.define(:phone, :email)

    module_function

    # The ContactHint of the company's ACTIVE customer `id`, or nil (unknown, malformed, archived or another company's).
    def contact_hint(id:, company:)
      return unless id.is_a?(String) && id.match?(UUID)

      phone, email = Customer.active.where(id:, company_id: company.id).pick(:phone_e164, :email)
      return unless phone

      parsed = Phonelib.parse(phone)
      ContactHint.new(phone: "+#{parsed.country_code} •••• #{phone[-VISIBLE_PHONE_DIGITS..]}", email: email.present?)
    end

    # Is `id` an active (not archived) customer of the company? An unknown or malformed id, or one from another company, is false.
    def active_id?(id:, company:)
      return false unless id.is_a?(String) && id.match?(UUID)

      Customer.active.exists?(id:, company_id: company.id)
    end

    # Where the visible appointment history of the company's customer `id` starts: when it was last restored from the archive,
    # or nil for all of it. Archived customers count, since their history outlives archiving; an unknown or malformed id, or
    # one from another company, is not found.
    def history_start!(id:, company:)
      found = id.is_a?(String) && id.match?(UUID) && Customer.where(id:, company_id: company.id).pick(:id, :restored_at)
      raise ActiveRecord::RecordNotFound unless found

      found.last
    end

    # { customer id => history start (restored_at, or nil) } of the company's ACTIVE customers among `ids`: who may still be
    # notified, and from when their appointments count as theirs.
    def active_history_starts(ids:, company:)
      return {} if ids.empty?

      Customer.active.where(id: ids, company_id: company.id).pluck(:id, :restored_at).to_h
    end

    # { customer id => full name } of the company's customers among `ids`. Archived ones are included: their appointments remain.
    def full_names(ids:, company:)
      return {} if ids.empty?

      Customer.where(id: ids, company_id: company.id).pluck(:id, :full_name).to_h
    end
  end
end
