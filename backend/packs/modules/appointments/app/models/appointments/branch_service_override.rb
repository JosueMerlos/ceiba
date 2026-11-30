module Appointments
  # A branch's own duration and/or price for a company service. TENANT table; the composite foreign keys already force the
  # branch and the service to belong to this company, the model reports it as a field error first. The currency is the
  # service's, so it is not stored. At least one of the two values must be present.
  class BranchServiceOverride < ApplicationRecord
    include BranchInCompany

    EDITABLE = %w[duration_minutes price_minor].freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    # Optional: a missing service is reported as a field error by `service_in_company`, not as "must exist".
    belongs_to :service, optional: true

    validates :duration_minutes, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: Service::MAX_MINUTES }, allow_nil: true
    validates :price_minor, numericality: { only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: Service::MAX_PRICE_MINOR }, allow_nil: true
    validates :service_id, uniqueness: { scope: :branch_id }, if: -> { service_id.present? && branch_id.present? }
    validate :overrides_something
    validate :branch_in_company
    validate :service_in_company

    # What the listings show: only overrides of live services (the panel cannot edit archived ones). The service is joined to
    # filter and preloaded (not eager-loaded, which would fold it into the join) so the serializer reads its currency without N+1.
    scope :listable, -> { joins(:service).merge(Service.unarchived).preload(:service) }

    private

    def overrides_something
      errors.add(:base, :empty) if duration_minutes.nil? && price_minor.nil?
    end

    def service_in_company
      errors.add(:service_id, :invalid) if service&.company_id != company_id
    end
  end
end
