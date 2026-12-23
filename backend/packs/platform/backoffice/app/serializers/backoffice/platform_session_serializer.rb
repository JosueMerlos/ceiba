module Backoffice
  # Must match components.schemas.PlatformSession EXACTLY.
  class PlatformSessionSerializer < Api::Serializer
    one :principal, key: :staff, resource: StaffSerializer
    attributes :csrf_token, expires_at: :iso8601
  end
end
