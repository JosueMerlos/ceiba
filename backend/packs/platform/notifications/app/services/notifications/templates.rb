module Notifications
  # Resolves and renders a message: the company's own template for (key, channel) or, without one, the platform default
  # (texts in the pack's locale). Every {{variable}} must be in the data: a missing one raises TemplateDataMissing instead
  # of sending a message with a hole.
  module Templates
    # What each template is for, which channels can carry it (in order of preference) and how many of them it uses:
    # `:every` channel that can reach the customer, or only the `:first_consented` one. The purpose is the template's,
    # never the caller's choice, so a reminder can never go out as a consent-free confirmation.
    Kind = Data.define(:key, :purpose, :channels, :policy)
    KINDS = [
      Kind.new(key: "appointment_confirmation", purpose: "appointment_confirmation", channels: %w[whatsapp email], policy: :every),
      Kind.new(key: "appointment_reminder", purpose: "appointment_reminders", channels: %w[whatsapp email], policy: :first_consented),
      Kind.new(key: "appointment_attendance_confirmed", purpose: "appointment_reminders", channels: %w[whatsapp], policy: :every)
    ].index_by(&:key).freeze
    # Platform email texts (the pack's locale), copied into every new company. WhatsApp templates are Meta's and are not copied.
    DEFAULTS = { "appointment_confirmation" => %w[email], "appointment_reminder" => %w[email] }.freeze
    TEXT_FIELDS = %w[subject title intro footer_reason].freeze
    PLACEHOLDER = /\{\{\s*([a-z0-9_]+)\s*\}\}/

    module_function

    def kind!(key) = KINDS.fetch(key.to_s) { raise UnknownTemplate, key }

    def available?(company:, key:, channel:)
      return WhatsappTemplates.defined?(key) if channel == "whatsapp"

      default?(key, channel) || Template.exists?(company_id: company.id, key:, channel:)
    end

    # `data` uses string keys; "company_name" is always the company's visible name.
    def render(company:, key:, channel:, data:)
      variables = data.merge("company_name" => Branding.visible_name(company))
      content = content_for(company, key, channel)
      texts = TEXT_FIELDS.to_h { |field| [ field.to_sym, interpolate(content.fetch(field, ""), variables) ] }
      Message.new(**texts, details: details(data["details"]), action: action(data["action"]), note: data["note"].presence,
                  unsubscribe_url: (data["unsubscribe_url"] if web_url?(data["unsubscribe_url"])), contact_line: data["contact_line"].presence)
    end

    # [[key, channel, content]] of every platform default, for seeding a company's own copies.
    def defaults = DEFAULTS.flat_map { |key, channels| channels.map { |channel| [ key, channel, default_content(key, channel) ] } }

    def default?(key, channel) = DEFAULTS.fetch(key, []).include?(channel)

    def content_for(company, key, channel)
      Template.find_by(company_id: company.id, key:, channel:)&.content ||
        (default?(key, channel) && default_content(key, channel)) || raise(UnknownTemplate, key)
    end

    def default_content(key, channel) = I18n.t("notifications.templates.#{key}.#{channel}").deep_stringify_keys

    def interpolate(text, variables)
      text.gsub(PLACEHOLDER) { variables.key?(Regexp.last_match(1)) ? variables[Regexp.last_match(1)].to_s : raise(TemplateDataMissing, Regexp.last_match(1)) }
    end

    # [label, value] or [label, value, { "label", "url" }]; a malformed row is dropped rather than half-rendered.
    def details(rows)
      Array(rows).filter_map do |row|
        next unless row.is_a?(Array) && row.size.between?(2, 3)

        [ row[0].to_s, row[1].to_s, link(row[2]) ]
      end
    end

    def action(value) = link(value)

    # Caller data ends up in an href: only absolute http(s) URLs, so a javascript: or data: URL never reaches a mail client.
    def link(value)
      return unless value.is_a?(Hash) && value["label"].present? && web_url?(value["url"])

      value.slice("label", "url")
    end

    def web_url?(url)
      url.is_a?(String) && URI.parse(url).then { |uri| uri.is_a?(URI::HTTP) && uri.host.present? }
    rescue URI::InvalidURIError
      false
    end
    private_class_method :content_for, :default_content, :interpolate, :details, :action, :link, :web_url?
  end
end
