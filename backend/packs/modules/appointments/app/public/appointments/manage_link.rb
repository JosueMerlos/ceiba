module Appointments
  # The signed link a customer uses to manage ONE appointment without logging in. The clear token travels in a message
  # or in the booking response and only its SHA-256 is stored. Whether a link still works is decided when it is read
  # (`usable?`), never by events: it must be live (not used, not revoked), not expired, and its appointment still to
  # happen, with an active customer whose history started before the booking (the phone may have changed hands).
  # Must run inside a tenant context.
  module ManageLink
    # 32 random bytes, URL-safe Base64 without padding.
    FORMAT = /\A[A-Za-z0-9_-]{43}\z/
    TTL_AFTER_START = 24.hours
    MESSAGE = PublicToken::MESSAGE
    BOOKING = PublicToken::BOOKING

    # A link that does not work, whatever the reason: the answer never tells them apart.
    class Invalid < StandardError
      def initialize(msg = "Este enlace ya no es válido") = super
    end

    module_function

    def issue!(appointment:, origin:, now: Time.current)
      token = SecureRandom.urlsafe_base64(32)
      PublicToken.create!(company_id: appointment.company_id, appointment_id: appointment.id, token_digest: digest(token),
                          purpose: PublicToken::PURPOSE, origin:, expires_at: appointment.starts_at + TTL_AFTER_START, created_at: now)
      token
    end

    # The page's path without its leading slash: the suffix of WhatsApp's URL button, whose host Meta fixes in the template.
    def path(company:, token:) = "c/#{company.slug}/manage/#{token}"

    def url(company:, token:) = "#{Notifications.public_base_url}/#{path(company:, token:)}"

    # The company's link for `token`, used or not (a replayed request must still find who it was), or nil.
    def resolve(company:, token:)
      return unless token.is_a?(String) && FORMAT.match?(token)

      PublicToken.find_by(company_id: company.id, token_digest: digest(token))
    end

    def usable?(token, now: Time.current)
      return false if token.used_at || token.revoked_at || token.expires_at <= now

      appointment = Appointment.find_by(company_id: token.company_id, id: token.appointment_id)
      appointment.present? && appointment.upcoming_at?(now) && current_customer?(appointment)
    end

    # Taken before the transition, so revoking the appointment's links leaves this one marked as the one used.
    def consume!(token, now: Time.current) = token.update!(used_at: now)

    def revoke_all!(appointment_id:, now: Time.current)
      PublicToken.live.where(appointment_id:).update_all(revoked_at: now)
    end

    def current_customer?(appointment)
      company = Tenancy::Directory.company!(appointment.company_id)
      starts = Customers::Lookup.active_history_starts(ids: [ appointment.customer_id ], company:)
      return false unless starts.key?(appointment.customer_id)

      !Appointment.before_history?(Appointment.booked_at_by_id([ appointment.id ])[appointment.id], starts[appointment.customer_id])
    end

    def digest(token) = OpenSSL::Digest::SHA256.hexdigest(token)
    private_class_method :current_customer?, :digest
  end
end
