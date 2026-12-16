module Appointments
  # A signed link to manage one appointment (only its digest is stored). Private to the pack: other packs and the
  # controllers go through Appointments::ManageLink. TENANT table.
  class PublicToken < ApplicationRecord
    PURPOSE = "manage_appointment".freeze
    ORIGINS = %w[message booking].freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    # Neither used nor revoked: whether it still works also depends on its expiry and its appointment.
    scope :live, -> { where(used_at: nil, revoked_at: nil) }
  end
end
