module Access
  module ApiKeys
    # A new token. It exists in plain text only in what this returns.
    module Token
      SECRET_LENGTH = 32
      PREFIX_LENGTH = 16
      ENVIRONMENTS = %w[live test].freeze
      # The log redaction repeats this shape; a spec ties the two.
      FORMAT = /\Acb_(?:#{ENVIRONMENTS.join('|')})_[A-Za-z0-9]{#{SECRET_LENGTH}}\z/

      Generated = Data.define(:token, :prefix, :digest)

      module_function

      # The mark tells a key of staging from a real one.
      def environment(env = ENV)
        value = env.fetch("API_KEY_ENVIRONMENT", "live")
        return value if ENVIRONMENTS.include?(value)

        raise ArgumentError, "API_KEY_ENVIRONMENT debe ser #{ENVIRONMENTS.join(' o ')}"
      end

      def generate(environment: self.environment)
        token = "cb_#{environment}_#{SecureRandom.alphanumeric(SECRET_LENGTH)}"

        Generated.new(token:, prefix: token.first(PREFIX_LENGTH), digest: ApiKey.digest(token))
      end
    end
  end
end
