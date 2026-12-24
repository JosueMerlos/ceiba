module Identity
  # Time-based one-time passwords (RFC 6238), independent of who owns the secret: the caller stores the secret and the
  # last accepted step. ROTP works in seconds; this API speaks in 30-second steps so a code cannot be reused.
  class Totp
    INTERVAL = 30
    # One step either way, for clock drift and for a code typed just as it rolls over.
    DRIFT = INTERVAL
    ISSUER = "Ceiba Plataforma"

    def self.generate_secret = ROTP::Base32.random

    def initialize(secret:, issuer: ISSUER)
      @totp = ROTP::TOTP.new(secret, issuer:, interval: INTERVAL)
    end

    def provisioning_uri(account:) = @totp.provisioning_uri(account)

    def qr_svg(account:)
      # Medium error correction: the default, the highest, is too dense for a phone camera at the size on screen.
      RQRCode::QRCode.new(provisioning_uri(account:), level: :m).as_svg(viewbox: true, use_path: true)
    end

    # The accepted step, or nil. `after_step` is the last step already used: that one and older ones are rejected.
    def verify(code, after_step: nil, now: Time.current)
      digits = code.to_s.delete(" ")
      return unless digits.match?(/\A\d{6}\z/)

      matched = @totp.verify(digits, drift_behind: DRIFT, drift_ahead: DRIFT, after: after_step && after_step * INTERVAL, at: now)
      matched && matched / INTERVAL
    end
  end
end
