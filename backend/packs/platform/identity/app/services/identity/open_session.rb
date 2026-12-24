module Identity
  # Issues a new session for a user who just proved who they are, revoking the one the browser carried (even another
  # user's) so a token fixed beforehand is useless, and audits it.
  module OpenSession
    def self.call(user:, ip:, user_agent:, previous_token:, now: Time.current)
      session = Session.transaction do
        Session.find_active_by_token(previous_token, now:)&.revoke!(now:)
        Session.issue!(user:, ip:, user_agent:, now:).tap do |issued|
          Audit.record_auth(action: "auth.login_succeeded", user_id: user.id, ip:, user_agent:, metadata: { session_id: issued.id })
        end
      end
      Authenticate::Result.new(token: session.token, current_session: CurrentSession.new(session))
    end
  end
end
