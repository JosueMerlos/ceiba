module Identity
  # Single-use recovery codes for a second factor. Only their digest is stored; the caller marks them used.
  module BackupCodes
    COUNT = 8
    LENGTH = 10
    # No 0/O or 1/I: the codes are copied by hand.
    ALPHABET = [ *"2".."9", *"A".."Z" ].without("I", "O").freeze

    module_function

    def generate
      Array.new(COUNT) { Array.new(LENGTH) { ALPHABET.sample(random: SecureRandom) }.join }
    end

    def format(code) = code.scan(/.{1,5}/).join("-")

    # HMAC with a server key: a dump of the digests alone cannot be brute-forced offline.
    def digest(code)
      OpenSSL::HMAC.hexdigest("SHA256", key, code.to_s.gsub(/[\s-]/, "").upcase)
    end

    def key = Rails.application.key_generator.generate_key("identity/backup_codes")
    private_class_method :key
  end
end
