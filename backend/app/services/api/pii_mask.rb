module Api
  # Enough to recognize a person on the phone, not enough to contact them.
  module PiiMask
    BULLETS = "•••".freeze

    module_function

    def phone(value)
      value && "•#{BULLETS} #{value.last(4)}"
    end

    # A one-letter mailbox would be the whole address: it shows no letter.
    def email(value)
      return unless value

      local, domain = value.split("@", 2)
      "#{local.length > 1 ? local[0] : ''}#{BULLETS}@#{domain}"
    end
  end
end
