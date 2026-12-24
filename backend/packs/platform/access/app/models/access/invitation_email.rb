module Access
  # The one normalization of an address on the invitation side, so that what is invited and what signs in compare alike.
  module InvitationEmail
    def self.normalize(email)
      trimmed = email.to_s.strip
      return trimmed if trimmed.match?(Invitation::FORBIDDEN_IN_EMAIL)

      trimmed.unicode_normalize(:nfkc).strip.downcase
    end
  end
end
