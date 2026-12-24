module Tenancy
  # The company's identity as a message shows it: visible name, brand color (Ceiba's green without one), initials for
  # when there is no logo, and the logo's ABSOLUTE URL (an email client cannot resolve a relative path).
  module MessageBranding
    CEIBA_GREEN = "#1D6C4E".freeze
    Identity = Data.define(:name, :color, :initials, :logo_url)

    module_function

    def for(company)
      name = visible_name(company)
      Identity.new(name:, color: company.primary_color.presence || CEIBA_GREEN, initials: initials(name), logo_url: logo_url(company))
    end

    # For messages that are not from one company (roles of the whole organization).
    def ceiba = Identity.new(name: "Ceiba", color: CEIBA_GREEN, initials: "C", logo_url: nil)

    def visible_name(company) = company.brand_name.presence || company.name

    def initials(name) = name.split.first(2).map { |word| word[0] }.join.upcase

    def logo_url(company)
      path = Tenancy::BrandingSerializer.assets_for(company, :logo)&.dig(:x2)
      path && "#{base_url}#{path}"
    end

    # The public origin (scheme, host and port) links in messages point to.
    def base_url
      options = ActionMailer::Base.default_url_options
      host = options[:host].presence || raise(KeyError, "Falta el host público del correo (PUBLIC_HOST)")
      port = options[:port] ? ":#{options[:port]}" : ""
      "#{options[:protocol] || 'http'}://#{host}#{port}"
    end
    private_class_method :initials, :logo_url
  end
end
