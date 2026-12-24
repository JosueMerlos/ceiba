module Identity
  # Too many wrong passwords for this address, whether or not it has an account.
  class AccountLocked < Error
    attr_reader :retry_after

    def initialize(retry_after)
      super("Demasiados intentos")
      @retry_after = retry_after
    end
  end
end
