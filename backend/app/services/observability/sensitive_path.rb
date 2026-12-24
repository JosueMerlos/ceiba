module Observability
  # Paths that carry a secret: the token of a signed appointment link (/c/:slug/manage/:token) or of an invitation works
  # like a password, so it never reaches a log line, an error body or Sentry. filter_parameters only filters parameters,
  # never the path they came from.
  module SensitivePath
    MANAGE_TOKEN = %r{(/manage/)[^/?#\s"]+}
    # "<organization uuid>.<secret>" after /invitations/ (API) or /invitacion/ (page), also URL-encoded as in ?next=. An
    # invitation's id has no dot, so those routes are left alone.
    INVITATION_TOKEN = %r{((?:/|%2F)(?:invitations|invitacion)(?:/|%2F))\h{8}(?:-\h{4}){3}-\h{12}(?:\.|%2E)[\w-]+}i
    FILTERED = "[FILTERED]".freeze

    module_function

    # `value` with every token replaced; anything that is not a String comes back as is.
    def redact(value) = value.is_a?(String) ? value.gsub(MANAGE_TOKEN, "\\1#{FILTERED}").gsub(INVITATION_TOKEN, "\\1#{FILTERED}") : value
  end
end
