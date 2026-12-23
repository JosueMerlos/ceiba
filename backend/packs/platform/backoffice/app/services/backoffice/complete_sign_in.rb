module Backoffice
  # Second step: swaps a pending session for a full one, only if the block accepts the code. The operator's row is locked
  # and the pending session is revoked conditionally, so two concurrent requests cannot both succeed.
  class CompleteSignIn
    Result = Data.define(:token, :current_session)

    # The block receives the locked operator, consumes the code and returns the audit entry ({ action:, metadata: }), or
    # nil if the code is not valid.
    def self.call(pending:, ip:, user_agent:)
      staff = pending.staff
      session = Session.transaction do
        staff.lock!
        # Another request already spent this pending session.
        raise ActionController::RoutingError, "No route matches" unless pending.revoke!

        audit = yield(staff) || raise(MfaCodeInvalid, "Código no válido")
        Audit.record_platform(staff_id: staff.id, **audit)
        Session.issue_full!(staff:, ip:, user_agent:)
      end
      Result.new(token: session.token, current_session: CurrentSession.new(session))
    rescue MfaCodeInvalid
      # Outside the transaction, so it is not rolled back with the attempt.
      Audit.record_platform(action: "staff.mfa_failed", staff_id: staff.id)
      raise
    end
  end
end
