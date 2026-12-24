module Access
  # Fields match components.schemas.ApiKey EXACTLY. Never the token or its digest. `params[:names]` is
  # { user id => summary } of the creators and `params[:rotatable_id]` the only key that may be rotated, or nil.
  class ApiKeySerializer < Api::Serializer
    attributes :id, :name, :prefix, :scopes

    attribute(:created_at) { |key| key.created_at.utc.iso8601 }
    attribute(:created_by_name) { |key| params.fetch(:names).fetch(key.created_by_user_id).full_name }
    attribute(:last_used_at) { |key| key.last_used_at&.utc&.iso8601 }
    attribute(:expires_at) { |key| key.expires_at&.utc&.iso8601 }
    attribute(:rotatable) { |key| key.id == params.fetch(:rotatable_id) }
  end
end
