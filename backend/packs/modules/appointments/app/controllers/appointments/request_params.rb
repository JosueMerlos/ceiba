module Appointments
  # Parsing of the request values the appointments controllers share (booking, agenda, availability). Each reader raises the 400 the API contract
  # promises: `typed_params` only reads the body and never lists, so these read what it cannot.
  module RequestParams
    UUID_FORMAT = /\A\h{8}-\h{4}-\h{4}-\h{4}-\h{12}\z/
    DATE_FORMAT = /\A\d{4}-\d{2}-\d{2}\z/
    ISO_8601_WITH_OFFSET = /\A(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})\z/
    # Room to let the use case report "too many" for a short overlong list, a bound for a hostile one.
    MAX_LIST_ITEMS = Availability::MAX_SERVICES * 2
    UUID_WITH_SEPARATOR_LENGTH = 37
    private_constant :UUID_FORMAT, :DATE_FORMAT, :ISO_8601_WITH_OFFSET, :MAX_LIST_ITEMS, :UUID_WITH_SEPARATOR_LENGTH

    private

    def uuid(value, name)
      raise ActionController::BadRequest, "#{name} must be a UUID" unless UUID_FORMAT.match?(value)

      value.downcase
    end

    # A comma separated string (a query) or an array of strings (a body), as UUIDs in the order given.
    def uuid_list(value, name)
      items = value.is_a?(Array) ? checked_array(value, name) : checked_string(value, name)
      items.map { uuid(it, name) }
    end

    def professional_param(value) = value == "any" ? :any : uuid(value, :professional_id)

    # An instant without an offset would silently take the server's zone, so it is rejected.
    def instant(value, name)
      match = ISO_8601_WITH_OFFSET.match(value)
      raise ActionController::BadRequest, "#{name} must be ISO 8601 with seconds and a UTC offset" unless match

      parsed = Time.iso8601(value)
      raise ArgumentError, "calendar overflow" unless same_wall_clock?(parsed, match)

      parsed
    rescue ArgumentError
      raise ActionController::BadRequest, "#{name} must be a valid ISO 8601 instant"
    end

    # Time.iso8601 rolls a day that does not exist (February 30th) into the next month: reading the parsed time back in the
    # offset it was written in must give the same digits.
    def same_wall_clock?(parsed, match)
      offset = match[7]
      written = offset == "Z" ? parsed.getutc : parsed.getlocal(offset)
      [ written.year, written.month, written.day, written.hour, written.min, written.sec ] == match.captures.first(6).map(&:to_i)
    end

    # Rack keeps the last value of a repeated parameter and the rest vanish silently; the raw query string still shows them.
    def reject_repeated_query_params(names)
      raw = Rack::Utils.parse_query(request.query_string)
      repeated = names.find { raw[it].is_a?(Array) }
      raise ActionController::BadRequest, "#{repeated} must be a single value" if repeated
    end

    def required_query_param(name) = optional_query_param(name) || raise(ActionController::ParameterMissing, name)

    # nil when absent or blank.
    def optional_query_param(name)
      value = params[name]
      return if value.blank?
      raise ActionController::BadRequest, "#{name} must be a single value" unless value.is_a?(String)

      value
    end

    def date(value, name)
      raise ActionController::BadRequest, "#{name} must be a date as YYYY-MM-DD" unless DATE_FORMAT.match?(value)

      Date.strptime(value, "%Y-%m-%d")
    rescue Date::Error
      raise ActionController::BadRequest, "#{name} must be a valid date as YYYY-MM-DD"
    end

    # The services of one appointment: at most `max`, none repeated.
    def bounded_distinct!(ids, name, max:)
      raise ActionController::BadRequest, "#{name} must have at most #{max} items" if ids.size > max
      raise ActionController::BadRequest, "#{name} must not repeat" if ids.uniq.size != ids.size

      ids
    end

    # A body object with only `keys`, each value passing the block and free of NUL bytes; symbol keys.
    def strict_object(raw, keys, name:)
      unknown = raw.keys - keys
      raise ActionController::BadRequest, "#{name} has unknown keys: #{unknown.join(', ')}" if unknown.any?

      values = raw.slice(*keys)
      bad = values.reject { |_key, value| yield(value) && !value.to_s.include?("\u0000") }.keys
      raise ActionController::BadRequest, "#{name} has invalid values: #{bad.join(', ')}" if bad.any?

      values.symbolize_keys
    end

    def checked_string(value, name)
      raise ActionController::BadRequest, "#{name} is too long" if value.length > MAX_LIST_ITEMS * UUID_WITH_SEPARATOR_LENGTH

      value.split(",", -1)
    end

    def checked_array(value, name)
      raise ActionController::BadRequest, "#{name} must be a list of UUIDs" unless value.all?(String)
      raise ActionController::BadRequest, "#{name} is too long" if value.size > MAX_LIST_ITEMS

      value
    end
  end
end
