module Access
  # The ONE query on API keys without an organization: when a request arrives with a token, nobody knows yet whose it is.
  # It reads one row by the digest of the token and nothing else; everything after runs inside the key's organization.
  module ApiKeyLookup
    FORMAT = /\Acb_(?:live|test)_[A-Za-z0-9]{32}\z/

    def self.call(token)
      return unless FORMAT.match?(token.to_s)

      ActsAsTenant.without_tenant { ApiKey.active.find_by(token_digest: ApiKey.digest(token))&.tap(&:readonly!) }
    end
  end
end
