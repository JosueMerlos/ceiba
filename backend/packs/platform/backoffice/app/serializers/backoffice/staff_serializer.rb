module Backoffice
  # Must match components.schemas.PlatformStaff EXACTLY.
  class StaffSerializer < Api::Serializer
    attributes :id, :email, :full_name
  end
end
