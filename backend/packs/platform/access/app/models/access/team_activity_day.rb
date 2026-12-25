module Access
  # How many people used the panel on a closed day; nil for the partial day recording started. TENANT table.
  class TeamActivityDay < ApplicationRecord
    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    validates :day, presence: true
    validates :people_count, numericality: { only_integer: true, greater_than_or_equal_to: 0 }, allow_nil: true
  end
end
