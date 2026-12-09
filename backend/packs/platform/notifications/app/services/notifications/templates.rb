module Notifications
  # Resolves and renders a message: the company's own template for (key, channel) or, without one, the platform default
  # (texts in the pack's locale). Every {{variable}} must be in the data: a missing one raises TemplateDataMissing instead
  # of sending a message with a hole.
  module Templates
    DEFAULTS = { "appointment_confirmation" => %w[email], "appointment_reminder" => %w[email] }.freeze
    TEXT_FIELDS = %w[subject title intro footer_reason].freeze
    PLACEHOLDER = /\{\{\s*([a-z0-9_]+)\s*\}\}/

    module_function

    def available?(company:, key:, channel:)
      default?(key, channel) || Template.exists?(company_id: company.id, key:, channel:)
    end

    # `data` uses string keys; "company_name" is always the company's visible name.
    def render(company:, key:, channel:, data:)
      variables = data.merge("company_name" => Branding.visible_name(company))
      texts = TEXT_FIELDS.to_h { |field| [ field.to_sym, interpolate(content_for(company, key, channel).fetch(field, ""), variables) ] }
      Message.new(**texts, details: details(data["details"]), action: action(data["action"]), note: data["note"].presence,
                  unsubscribe_url: data["unsubscribe_url"].presence, contact_line: data["contact_line"].presence)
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

    def details(rows) = Array(rows).filter_map { |row| row.is_a?(Array) && row.size == 2 ? row.map(&:to_s) : nil }

    def action(value) = value.is_a?(Hash) && value["label"].present? && value["url"].present? ? value.slice("label", "url") : nil
    private_class_method :content_for, :default_content, :interpolate, :details, :action
  end
end
