module Backoffice
  # Signing out ends every support access of the operator, not only the ones opened from this session: an older one may
  # have gone idle, which leaves it unable to sign out but still holding a support grant open.
  module SignOut
    module_function

    def call(current_session)
      Session.transaction do
        current_session.revoke!
        SupportSession.joins(:grant).where(revoked_at: nil, grant: { staff_id: current_session.record.staff_id })
          .update_all(revoked_at: Time.current)
      end
    end
  end
end
