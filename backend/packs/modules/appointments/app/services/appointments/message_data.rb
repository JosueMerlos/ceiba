module Appointments
  # The data of an appointment's confirmation or reminder for Notifications.deliver: the {{variables}} of the email and
  # WhatsApp templates and the email's detail rows, all in the branch's time zone and the company's language. With the token
  # of a signed link it adds the button to the customer's page ("action", and "manage_path" for WhatsApp's URL button, whose
  # base is fixed in the approved template), the reminder's opt-out pointing to that same page, and a note with the
  # company's window; without one, the note only offers the branch's phone.
  class MessageData
    CURRENCY_SYMBOLS = { "NIO" => "C$", "USD" => "US$" }.freeze
    MAPS_URL = "https://www.google.com/maps/search/?api=1&query=".freeze

    def self.call(...) = new(...).call

    # `kind` is :confirmation or :reminder; `now` decides "hoy" / "mañana".
    def initialize(appointment:, kind:, now: Time.current, manage_token: nil)
      @appointment = appointment
      @kind = kind
      @manage_token = manage_token
      @company = Tenancy::Directory.company!(appointment.company_id)
      @branch = Tenancy::Directory.branch!(appointment.branch_id, company_id: appointment.company_id)
      @zone = ActiveSupport::TimeZone[@branch.time_zone]
      @starts = appointment.starts_at.in_time_zone(@zone)
      @today = now.in_time_zone(@zone).to_date
    end

    def call
      lines = @appointment.services_snapshot.to_a
      names = Service.where(company_id: @company.id, id: lines.map(&:service_id)).pluck(:id, :name).to_h.values_at(*lines.map(&:service_id))
      {
        "when_short" => @kind == :reminder ? "#{day_label} a las #{clock(@starts)}" : "#{date(@starts)}, #{clock(@starts)}",
        "when_long" => "#{date(@starts).upcase_first}, #{clock(@starts)}",
        "when_at" => "#{date(@starts)} a las #{clock(@starts)}",
        "day_label" => day_label, "day_title" => day_label.upcase_first,
        "services" => names.join(" + "), "professional_name" => professional_name, "branch_name" => @branch.name,
        "details" => details(names), "note" => note(lines), "contact_line" => [ visible_name, @branch.address.presence, phone ].compact.join(" · ")
      }.merge(link_fields)
    end

    private

    def details(names)
      ends = @appointment.ends_at.in_time_zone(@zone)
      [ [ "Cuándo", "#{date(@starts).upcase_first}, #{clock(@starts)} a #{clock(ends)}" ], [ "Servicios", names.join(" · ") ],
        [ "Con", professional_name ], where ]
    end

    def where
      return [ "Dónde", @branch.name ] if @branch.address.blank?

      [ "Dónde", "#{@branch.name} · #{@branch.address}", { "label" => "Cómo llegar", "url" => MAPS_URL + URI.encode_www_form_component(@branch.address) } ]
    end

    def link_fields
      return {} unless @manage_token

      url = ManageLink.url(company: @company, token: @manage_token)
      fields = { "action" => { "label" => "Ver o cambiar mi cita", "url" => url }, "manage_path" => ManageLink.path(company: @company, token: @manage_token) }
      @kind == :reminder ? fields.merge("unsubscribe_url" => url) : fields
    end

    def note(lines)
      total = "Total #{money(lines.sum(&:price_minor), lines.first&.currency || @company.currency)}, se paga en el local."
      return [ "Puede cambiarla o cancelarla desde ese enlace #{window_text}.", phone && "Después, llame al #{phone}.", total ].compact.join(" ") if @manage_token

      phone ? "Para cambiarla o cancelarla, llame al #{phone}. #{total}" : total
    end

    def window_text
      hours = Modules.settings_for(:appointments, company: @company).fetch("cancellation_window_hours")
      return "hasta la hora de la cita" if hours.zero?

      "hasta #{hours} #{hours == 1 ? 'hora' : 'horas'} antes"
    end

    def day_label
      @day_label ||= case (@starts.to_date - @today).to_i
      when 0 then "hoy"
      when 1 then "mañana"
      when 2..6 then "el #{I18n.t('date.day_names')[@starts.wday]}"
      else "el #{date(@starts)}"
      end
    end

    def date(time) = "#{I18n.t('date.day_names')[time.wday]} #{time.day} de #{I18n.t('date.month_names')[time.month]}"

    def clock(time) = format("%d:%02d %s", time.hour % 12 == 0 ? 12 : time.hour % 12, time.min, time.hour < 12 ? "a. m." : "p. m.")

    def money(minor, currency)
      units, cents = minor.divmod(100)
      amount = units.to_s.reverse.scan(/\d{1,3}/).join(",").reverse
      "#{CURRENCY_SYMBOLS.fetch(currency, currency)} #{amount}#{format('.%02d', cents) unless cents.zero?}"
    end

    def phone = (@phone ||= @branch.phone_e164.presence && Phonelib.parse(@branch.phone_e164).national)

    def professional_name = (@professional_name ||= Professional.where(company_id: @company.id).find(@appointment.professional_id).display_name)

    def visible_name = @company.brand_name.presence || @company.name
  end
end
