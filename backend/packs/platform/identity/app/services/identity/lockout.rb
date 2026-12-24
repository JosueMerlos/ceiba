module Identity
  # Progressive lock of one address: every 5th wrong password locks it for longer, up to a cap. Attempts made while it is
  # locked are not counted, so nobody can stretch a lock by insisting.
  class Lockout
    ATTEMPTS = 5
    LADDER = [ 1.minute, 5.minutes, 15.minutes ].freeze
    FORGET_AFTER = 24.hours

    COUNT_FAILURE = <<~SQL.squish.freeze
      INSERT INTO sign_in_lockouts (email_digest, failures, last_failure_at, created_at, updated_at)
      VALUES (:digest, 1, :now, :now, :now)
      ON CONFLICT (email_digest) DO UPDATE SET
        failures = CASE WHEN sign_in_lockouts.last_failure_at < :forgotten THEN 1 ELSE sign_in_lockouts.failures + 1 END,
        last_failure_at = :now,
        updated_at = :now
      WHERE sign_in_lockouts.grace_until IS NULL OR sign_in_lockouts.grace_until <= :now
      RETURNING failures
    SQL

    GRANT_GRACE = <<~SQL.squish.freeze
      INSERT INTO sign_in_lockouts (email_digest, failures, grace_until, created_at, updated_at)
      VALUES (:digest, 0, :until, :now, :now)
      ON CONFLICT (email_digest) DO UPDATE SET
        failures = 0, locked_until = NULL, last_failure_at = NULL, grace_until = :until, updated_at = :now
    SQL

    def initialize(email, now: Time.current)
      @digest = Audit.pseudonymize(User.normalize_value_for(:email, email.to_s))
      @now = now
    end

    attr_reader :digest

    # Seconds left of the lock, or nil.
    def remaining
      locked_until = SignInLockout.where(email_digest: digest).pick(:locked_until)
      (locked_until - @now).ceil if locked_until && locked_until > @now
    end

    # One statement, so parallel failures are all counted.
    def record_failure
      sql = SignInLockout.sanitize_sql([ COUNT_FAILURE, { digest:, now: @now, forgotten: @now - FORGET_AFTER } ])
      failures = SignInLockout.connection.select_value(sql)
      return unless failures && (failures % ATTEMPTS).zero?

      wait = LADDER.fetch((failures / ATTEMPTS) - 1, LADDER.last)
      SignInLockout.where(email_digest: digest).update_all(locked_until: @now + wait, updated_at: @now)
    end

    GRACE = 10.minutes

    # Lifts the lock and, for a while, stops counting: the owner who just proved the inbox gets to sign in even if someone
    # keeps failing on purpose. The first successful sign-in ends it; the limit per address of origin still applies.
    def grant_grace
      sql = SignInLockout.sanitize_sql([ GRANT_GRACE, { digest:, now: @now, until: @now + GRACE } ])
      SignInLockout.connection.execute(sql)
    end

    def clear = SignInLockout.where(email_digest: digest).delete_all
  end
end
