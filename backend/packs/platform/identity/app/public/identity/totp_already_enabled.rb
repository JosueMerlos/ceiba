module Identity
  # The user already has a second factor: it is never replaced by starting over.
  class TotpAlreadyEnabled < Error; end
end
