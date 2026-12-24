module Identity
  # Retention of the sign-in records, in batches: none of them is good for anything a week after it expires.
  module Purge
    RETENTION = 7.days
    BATCH_SIZE = 1_000

    module_function

    def expired(now: Time.current)
      cutoff = now - RETENTION

      [
        PendingSignIn.where(expires_at: ...cutoff),
        PasswordReset.where(expires_at: ...cutoff),
        # A lockout has no expiry of its own: the last of its dates says when it stopped mattering.
        SignInLockout.where("COALESCE(GREATEST(last_failure_at, locked_until, grace_until), updated_at) < ?", cutoff)
      ].sum { it.in_batches(of: BATCH_SIZE).delete_all }
    end
  end
end
