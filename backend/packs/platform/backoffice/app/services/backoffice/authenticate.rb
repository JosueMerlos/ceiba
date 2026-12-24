module Backoffice
  # First step: email and password. Issues a PENDING session; the second factor turns it into a full one.
  class Authenticate
    Result = Data.define(:token, :current_session, :step)

    def self.call(email:, password:, previous_token:, ip:, user_agent:)
      staff = Staff.authenticate_by(email: email.to_s, password: password.to_s)
      reject!(email) unless staff&.active?

      session = Session.transaction do
        staff.lock! # the same order as the second factor (operator, then its sessions), or the two can deadlock
        (Session.find_pending(previous_token) || Session.find_full(previous_token))&.revoke!
        Audit.record_platform(action: "staff.login_succeeded", staff_id: staff.id)
        Session.issue_pending!(staff:, ip:, user_agent:)
      end
      Result.new(token: session.token, current_session: CurrentSession.new(session), step: staff.totp_enabled? ? "verify" : "enroll")
    end

    # Audited outside any transaction, so it survives the 401. Only a pseudonym of the email is stored.
    def self.reject!(email)
      normalized = Staff.normalize_value_for(:email, email.to_s)
      Audit.record_platform(
        action: "staff.login_failed", staff_id: Staff.where(email: normalized).pick(:id),
        metadata: { email_digest: Audit.pseudonymize(normalized) }
      )
      raise Identity::InvalidCredentials, "Credenciales inválidas"
    end
    private_class_method :reject!
  end
end
