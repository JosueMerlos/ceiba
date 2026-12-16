module Observability
  # Paths that carry a secret: the token of a signed appointment link (/c/:slug/manage/:token) works like a password for
  # one appointment, so it never reaches a log line, an error body or Sentry. filter_parameters only filters parameters,
  # never the path they came from.
  module SensitivePath
    MANAGE_TOKEN = %r{(/manage/)[^/?#\s"]+}
    FILTERED = "[FILTERED]".freeze

    module_function

    # `value` with every token replaced; anything that is not a String comes back as is.
    def redact(value) = value.is_a?(String) ? value.gsub(MANAGE_TOKEN, "\\1#{FILTERED}") : value
  end
end
