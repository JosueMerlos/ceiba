module Appointments
  # A signed link to manage one appointment (only its digest is stored). Private to the pack: other packs and the
  # controllers go through Appointments::ManageLink. TENANT table.
  class PublicToken < ApplicationRecord
    PURPOSE = "manage_appointment".freeze
    # `message`: sent to the customer's own channel (confirmation, reminders). `booking`: returned to whoever booked.
    MESSAGE = "message".freeze
    BOOKING = "booking".freeze
    ORIGINS = [ MESSAGE, BOOKING ].freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    # Neither used nor revoked: whether it still works also depends on its expiry and its appointment.
    scope :live, -> { where(used_at: nil, revoked_at: nil) }

    # Only a link that reached the customer's own channel proves more than knowing a phone: it may see and change their reminders.
    def reaches_customer? = origin == MESSAGE
  end
end
