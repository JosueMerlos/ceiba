module Access
  # Fields match components.schemas.ApiKeyCreated EXACTLY: the only answer that carries the token.
  class IssuedApiKeySerializer < ApiKeySerializer
    attribute(:token) { params.fetch(:token) }
  end
end
