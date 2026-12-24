require "net/http"

module Identity
  # Refuses passwords that are known from data breaches. Only the first five characters of the SHA-1 leave the server, and
  # the service answers with every suffix under them. If it cannot answer, the password is let through: an outage elsewhere
  # must not stop people from setting one.
  module BreachedPassword
    RANGE_URL = "https://api.pwnedpasswords.com/range/".freeze
    TIMEOUT = 1 # seconds
    SUFFIX = /\A\h{35}:\d+\s*\z/

    Unavailable = Class.new(StandardError)

    module_function

    def ensure_safe!(password)
      raise PasswordBreached, "La contraseña aparece en filtraciones" if found?(password)
    end

    def found?(password)
      # A short one is refused for its length anyway.
      return false unless Rails.configuration.x.auth.check_breached_passwords && password.length >= User::MINIMUM_PASSWORD_LENGTH

      digest = OpenSSL::Digest::SHA1.hexdigest(password).upcase
      suffix = digest[5..]
      lines(digest[0, 5]).any? { |line| line.start_with?(suffix) && line[/\d+\s*\z/].to_i.positive? }
    rescue StandardError => e
      # The class only: a message could quote the request.
      Rails.logger.warn("breached_password.unavailable error=#{e.class}")
      false
    end

    def lines(prefix)
      uri = URI.parse("#{RANGE_URL}#{prefix}")
      response = Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: TIMEOUT, read_timeout: TIMEOUT, max_retries: 0) do |http|
        http.get(uri.path, "Add-Padding" => "true", "User-Agent" => "Ceiba")
      end
      raise Unavailable unless response.is_a?(Net::HTTPSuccess)

      response.body.to_s.each_line.to_a.tap { |lines| raise Unavailable unless lines.any? && lines.all? { SUFFIX.match?(it) } }
    end
    private_class_method :lines
  end
end
