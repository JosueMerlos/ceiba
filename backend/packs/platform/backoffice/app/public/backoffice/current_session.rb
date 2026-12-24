module Backoffice
  # The operator session a request presents: resolves the cookie's token and exposes what the rest of the app may know
  # about it, without leaking the `Session` model.
  class CurrentSession
    CSRF_KEY_PURPOSE = "ceiba/backoffice/csrf".freeze
    COOKIE_NAME = "ceiba_platform_session".freeze

    attr_reader :principal, :record

    def self.cookie = Api::HostCookie.new(COOKIE_NAME)

    # A full session (password and second factor), or nil. `touch: false` reads it without renewing its idle timeout.
    def self.resolve(token, touch: true, now: Time.current)
      session = Session.find_full(token, now:)
      return unless session

      session.touch_activity!(now:) if touch
      new(session)
    end

    # A session pending the second factor, or nil. It only reaches the mfa endpoints.
    def self.resolve_pending(token, now: Time.current)
      session = Session.find_pending(token, now:)
      session && new(session)
    end

    def initialize(record)
      @record = record
      staff = record.staff
      @principal = Access::Principal::PlatformStaff.new(id: staff.id, email: staff.email, full_name: staff.full_name)
    end

    def expires_at = record.expires_at

    # CSRF token bound to THIS session, stateless; it changes when the session rotates.
    def csrf_token
      key = Rails.application.key_generator.generate_key(CSRF_KEY_PURPOSE, 32)
      OpenSSL::HMAC.hexdigest("SHA256", key, record.id)
    end

    def valid_csrf_token?(candidate)
      candidate.is_a?(String) && ActiveSupport::SecurityUtils.secure_compare(candidate, csrf_token)
    end

    def revoke!
      Session.transaction do
        record.revoke!
        Audit.record_platform(action: "staff.logout", staff_id: record.staff_id)
      end
    end
  end
end
