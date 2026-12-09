module Notifications
  # Fields match components.schemas.Consent EXACTLY. The evidence (actor, IP, user agent) is never serialized.
  class ConsentSerializer < Api::Serializer
    attributes :id, :purpose, :channel, :source, :notice_version, :revoke_source

    attribute(:granted_at) { |consent| consent.granted_at.iso8601 }
    attribute(:revoked_at) { |consent| consent.revoked_at&.iso8601 }
  end
end
