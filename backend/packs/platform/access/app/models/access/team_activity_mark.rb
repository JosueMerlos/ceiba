module Access
  # One person used the panel on a day of the business. Deleted when that day is closed. TENANT table.
  class TeamActivityMark < ApplicationRecord
    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    validates :user_id, :day, presence: true
  end
end
