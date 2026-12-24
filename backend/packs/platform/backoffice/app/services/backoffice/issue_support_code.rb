module Backoffice
  # The one-use code that takes a grant to the panel; only its digest is stored.
  module IssueSupportCode
    module_function

    # Returns [code, expires_at].
    def call(grant:, platform_session_id:)
      code = SecureRandom.urlsafe_base64(32)
      expires_at = SupportSession::CODE_LIFETIME.from_now
      SupportSession.create!(grant:, platform_session_id:, code_digest: SupportSession.digest(code), code_expires_at: expires_at)
      [ code, expires_at ]
    end
  end
end
