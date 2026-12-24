module Identity
  # The known second factor of the demo accounts of a development machine, so that actions that ask for a code can be
  # tried out. A published secret is no second factor at all, so it refuses to exist in production.
  module DevelopmentTwoFactor
    TOTP_SECRET = "CEIBADEMOOWNERTOTP234567CEIBADEM".freeze

    def self.ensure!(user_id:)
      raise "El 2FA de demo nunca se crea en producción" if Rails.env.production?

      # An existing one is left alone: reseeding must not reopen the last used code.
      UserTotpCredential.find_by(user_id:) || UserTotpCredential.create!(user_id:, secret: TOTP_SECRET, enabled_at: Time.current)
    end
  end
end
