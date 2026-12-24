module Notifications
  # The WhatsApp side of each template. Meta approves a template by NAME and the ORDER of its parameters, so these are
  # fixed here and never copied into a company's editable templates. A free text reply has a locale text instead.
  module WhatsappTemplates
    CONFIRM_ATTENDANCE = "confirm_attendance".freeze

    # `link_*`: the same template plus a URL button to the customer's page, used only with the setting on and a link in the data.
    ALL = {
      "appointment_confirmation" => { name: "ceiba_cita_reservada", link_name: "ceiba_cita_reservada_enlace",
                                      params: %w[customer_first_name company_name when_long services professional_name branch_name] },
      "appointment_reminder" => { name: "ceiba_recordatorio", confirm_name: "ceiba_recordatorio_confirmar",
                                  link_name: "ceiba_recordatorio_enlace", link_confirm_name: "ceiba_recordatorio_confirmar_enlace",
                                  params: %w[day_title when_at company_name branch_name professional_name] },
      "appointment_attendance_confirmed" => { text: "notifications.whatsapp.attendance_confirmed" }
    }.freeze

    module_function

    def defined?(key) = ALL.key?(key)

    # `data` uses string keys; "company_name" is always the company's visible name.
    def render(company:, key:, data:, settings:)
      spec = ALL.fetch(key) { raise UnknownTemplate, key }
      variables = data.merge("company_name" => Tenancy::MessageBranding.visible_name(company))
      return text_message(spec, variables, settings) if spec[:text]

      confirm = spec[:confirm_name] && settings.confirm_button?
      link = spec[:link_name] && settings.manage_link_button? && variables["manage_path"].present?
      WhatsappMessage.new(name: template_name(spec, confirm:, link:), language: settings.language,
                          params: spec[:params].map { param(variables, it) }, buttons: confirm ? [ CONFIRM_ATTENDANCE ] : [], text: nil,
                          url_buttons: link ? [ variables["manage_path"] ] : [])
    end

    def template_name(spec, confirm:, link:)
      return confirm ? spec[:link_confirm_name] : spec[:link_name] if link

      confirm ? spec[:confirm_name] : spec[:name]
    end

    def text_message(spec, variables, settings)
      text = I18n.t(spec[:text]).gsub(Templates::PLACEHOLDER) { param(variables, Regexp.last_match(1)) }
      WhatsappMessage.new(name: nil, language: settings.language, params: [], buttons: [], text:)
    end

    # Meta refuses a parameter with a line break, a tab or more than four spaces in a row.
    def param(variables, name)
      raise TemplateDataMissing, name unless variables.key?(name)

      variables[name].to_s.squish
    end
    private_class_method :template_name, :text_message, :param
  end
end
