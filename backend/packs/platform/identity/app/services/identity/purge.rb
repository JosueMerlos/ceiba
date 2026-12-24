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
      ].sum { delete_in_batches(it) }
    end

    # The condition is repeated on the outer DELETE: a row refreshed meanwhile is looked at again and kept. That batch then
    # deletes less than its size, so only an empty one ends the loop.
    def delete_in_batches(expired)
      key = expired.klass.primary_key
      total = 0
      loop do
        deleted = expired.where(key => expired.limit(BATCH_SIZE).select(key)).delete_all
        break total if deleted.zero?

        total += deleted
      end
    end
    private_class_method :delete_in_batches
  end
end
