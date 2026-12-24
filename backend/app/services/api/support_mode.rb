module Api
  # Support mode: a platform operator reading the panel with a support grant. The root app only knows the header; the
  # back-office pack registers who resolves it (the root must not depend on that pack).
  module SupportMode
    HEADER = "X-Ceiba-Support-Grant".freeze

    class << self
      # Responds to authenticate!(request:, token_cookies:) and returns the principal, or raises.
      attr_accessor :authenticator
    end
  end
end
