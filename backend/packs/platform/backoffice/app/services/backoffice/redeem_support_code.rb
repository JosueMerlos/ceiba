module Backoffice
  # Turns a handoff code into a support session, once. A used, late or made-up code is the same "not found".
  module RedeemSupportCode
    module_function

    # Returns [access, token]. `previous_token`: the support session the browser already had, which ends.
    def call(code:, previous_token: nil)
      not_found! unless SupportSession.usable?(code)

      SupportSession.transaction do
        session = SupportSession.lock.find_by(code_digest: SupportSession.digest(code))
        not_found! unless session && redeemable?(session)

        token = SecureRandom.urlsafe_base64(32)
        session.update!(redeemed_at: Time.current, token_digest: SupportSession.digest(token))
        revoke_previous(previous_token)
        access = SupportAccess.new(session)
        access.record("support.session_started")
        [ access, token ]
      end
    end

    def redeemable?(session)
      session.redeemed_at.nil? && session.revoked_at.nil? && Time.current < session.code_expires_at &&
        session.grant.current? && session.operator_present?
    end

    def revoke_previous(token)
      return unless SupportSession.usable?(token)

      SupportSession.where(token_digest: SupportSession.digest(token), revoked_at: nil).update_all(revoked_at: Time.current)
    end

    def not_found! = raise(ActiveRecord::RecordNotFound, "No se encontró el recurso")
    private_class_method :redeemable?, :revoke_previous, :not_found!
  end
end
