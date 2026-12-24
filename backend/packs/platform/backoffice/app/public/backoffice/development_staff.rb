module Backoffice
  # The demo operator of a development machine, with a known password and TOTP secret. Those credentials open every tenant,
  # so it refuses to exist in production.
  module DevelopmentStaff
    EMAIL = "operador@plataforma.ceiba.test".freeze
    PASSWORD = "ceiba-demo-2026".freeze
    TOTP_SECRET = "CEIBADEMOSTAFFTOTP234567CEIBADEM".freeze

    def self.ensure!
      raise "El operador de demo nunca se crea en producción" if Rails.env.production?

      # An existing one is left alone: reseeding must not reopen the last used code.
      Staff.find_by(email: EMAIL) ||
        Staff.create!(email: EMAIL, full_name: "Operador Demo", password: PASSWORD, totp_secret: TOTP_SECRET, totp_enabled_at: Time.current)
    end
  end
end
