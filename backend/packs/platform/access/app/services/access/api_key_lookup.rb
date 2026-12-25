module Access
  # The ONE query on API keys without an organization: when a request arrives with a token, nobody knows yet whose it is.
  # It reads one row by the digest of the token and nothing else, through a function because row level security hides every
  # key until an organization is set; everything after runs inside the key's organization.
  module ApiKeyLookup
    def self.call(token)
      return unless ApiKeys::Token::FORMAT.match?(token.to_s)

      source = ApiKey.sanitize_sql([ "cross_tenant_active_api_key(?) AS api_keys", ApiKey.digest(token) ])
      ActsAsTenant.without_tenant { ApiKey.from(source).active.take&.tap(&:readonly!) }
    end
  end
end
