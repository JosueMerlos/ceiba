module Observability
  # Secrets that filter_parameters cannot catch, because it only filters parameters by name: the token of a signed
  # appointment link (/c/:slug/manage/:token) or of an invitation, part of a path, and an API key anywhere in a text.
  # They work like a password, so they never reach a log line, an error body or Sentry.
  module SensitivePath
    MANAGE_TOKEN = %r{(/manage/)[^/?#\s"]+}
    # "<organization uuid>.<secret>" after /invitations/ (API) or /invitacion/ (page), also URL-encoded as in ?next=. An
    # invitation's id has no dot, so those routes are left alone.
    INVITATION_TOKEN = %r{((?:/|%2F)(?:invitations|invitacion)(?:/|%2F))\h{8}(?:-\h{4}){3}-\h{12}(?:\.|%2E)[\w-]+}i
    # A whole API key, wherever it shows up; the short mask a screen shows is not one.
    API_KEY = /cb_(?:live|test)_[A-Za-z0-9]{32}/
    FILTERED = "[FILTERED]".freeze

    module_function

    # `value` with every token replaced; anything that is not a String comes back as is.
    def redact(value)
      return value unless value.is_a?(String)

      value.gsub(MANAGE_TOKEN, "\\1#{FILTERED}").gsub(INVITATION_TOKEN, "\\1#{FILTERED}").gsub(API_KEY, FILTERED)
    end
  end
end
