module Backoffice
  # The support session a request presents (cookie plus grant header), and the record of what it reads.
  class SupportAccess
    COOKIE_NAME = "ceiba_support_session".freeze
    CSRF_KEY_PURPOSE = "ceiba/support/csrf".freeze

    attr_reader :session, :principal

    def self.cookie = Api::HostCookie.new(COOKIE_NAME)

    # The live session for this cookie token and this grant id, or raises SupportGrantExpired.
    def self.resolve!(token, grant_id)
      session = SupportSession.usable?(token) && SupportSession.includes(:platform_session, grant: :staff)
        .find_by(token_digest: SupportSession.digest(token))
      raise SupportGrantExpired unless session && session.grant_id == grant_id && session.live?

      new(session)
    end

    # For the panel's own endpoints: reads only, and each one on record before anything is read.
    def self.authenticate!(request:, cookies:)
      raise SupportReadOnly unless request.get? || request.head?

      access = resolve!(cookies[cookie.name], request.headers[Api::SupportMode::HEADER])
      access.record_view(request.route_uri_pattern.to_s.delete_suffix("(.:format)"))
      access.principal
    end

    def initialize(session)
      @session = session
      staff = session.grant.staff
      @principal = Access::Principal::StaffSupport.new(
        id: staff.id, email: staff.email, full_name: staff.full_name, organization_id: session.grant.organization_id, grant_id: session.grant_id
      )
    end

    def grant = session.grant

    # Commits on its own: the panel calls it outside any transaction, so a failure means nothing gets read.
    def record_view(route) = record("support.viewed", route:)

    def record(action, **metadata)
      Audit.record_platform(action:, staff_id: grant.staff_id, organization_id: grant.organization_id, grant_id: grant.id, metadata:)
    end

    def csrf_token
      key = Rails.application.key_generator.generate_key(CSRF_KEY_PURPOSE, 32)
      OpenSSL::HMAC.hexdigest("SHA256", key, session.id)
    end

    def valid_csrf_token?(candidate)
      candidate.is_a?(String) && ActiveSupport::SecurityUtils.secure_compare(candidate, csrf_token)
    end
  end
end
