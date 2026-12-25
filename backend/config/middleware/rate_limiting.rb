# Layer-1 rate limiting: Rack::Attack BEFORE authentication and without touching the database. It only uses keys available
# without a session: the real IP, and the email in the login body.
#
# This file holds the logic (limits, keys, 429 responses) so it can be tested; the rules are registered in
# config/initializers/throttling.rb. Not autoloaded (initializers cannot see app/); Api::Problem is resolved when responding.
require "digest"
require "json"
require_relative "operator_tools"

module RateLimiting
  LOGIN_PATH = %r{\A/api/v1/auth/login(\.\w+)?\z} # with or without a format extension: Rails would accept it too
  # The public booking page and its availability (one counter), with the slug captured as any non-slash segment: whether it is a valid slug is the endpoint's
  # call (a 404), not this layer's. Compared on the DECODED, slash-squeezed path, ignoring case and surrounding whitespace, which is how the router will
  # resolve it: a variant must not slip past with a counter of its own while still reaching the endpoint.
  PUBLIC_AVAILABILITY_PATH = %r{\A/api/public/v1/c/([^/]+)(?:/availability)?/?\z}i
  # Creating a public booking, matched the same way.
  PUBLIC_BOOKING_PATH = %r{\A/api/public/v1/c/([^/]+)/appointments/?\z}i
  # What a customer changes from the signed link of one appointment (cancel, reschedule, reminders), matched the same way.
  # Only writes: looking at the appointment is read-only, and the token is a 256-bit secret, not something to guess.
  PUBLIC_MANAGE_PATH = %r{\A/api/public/v1/c/([^/]+)/manage/[^/]+/(?:cancellation|reschedule|reminders/[^/]+)/?\z}i
  # The link's availability runs the whole engine: it shares the link's budget, so one booking buys no extra searches.
  PUBLIC_MANAGE_AVAILABILITY_PATH = %r{\A/api/public/v1/c/([^/]+)/manage/[^/]+/availability/?\z}i
  # Branding files served by Tenancy::Storage::RepresentationsController (matched on the decoded, slash-squeezed path).
  STORAGE_PATH = %r{\A/api/storage/}
  # The operator's sign-in, matched on the decoded, slash-squeezed path (see public_slug).
  PLATFORM_LOGIN_PATH = %r{\A/api/v1/platform/auth/login/?\z}i
  PLATFORM_MFA_PATH = %r{\A/api/v1/platform/auth/mfa(?:/enrollment/confirmation)?/?\z}i
  PLATFORM_API_PATH = %r{\A/api/v1/platform/}
  # The anonymous side of an invitation, matched on the decoded, slash-squeezed path.
  INVITATION_PATH = %r{\A/api/v1/invitations/}i
  PROBE_PATHS = %w[/api/health /api/ready].freeze
  # The WhatsApp webhook: Meta posts bursts from a few IPs, so it has its own limit instead of the catch-all, and the
  # nonexistent-route ban (driven by other traffic from a shared IP) must not cut it off. Exact path, as the router has it.
  WHATSAPP_WEBHOOK_PATH = %r{\A/api/webhooks/whatsapp/?\z}i
  MAX_LOGIN_BODY_BYTES = 4096
  # Asking for a password reset link and using it, matched on the decoded, slash-squeezed path. One counter for both.
  PASSWORD_RESET_PATH = %r{\A/api/v1/auth/password-resets(?:/confirmation)?/?\z}i
  # Vulnerability scanners that announce themselves. Plain HTTP clients are not here: they are legitimate tools.
  BLOCKED_AGENTS = /sqlmap|nikto|nmap|masscan|zgrab|nuclei|wpscan|dirbuster|gobuster/i

  # limit: requests per window; period: window seconds; ban: block seconds (only the nonexistent-route rule).
  RULES = {
    catch_all: { limit: 600, period: 5.minutes.to_i },
    login_ip: { limit: 30, period: 15.minutes.to_i },
    login_email: { limit: 10, period: 15.minutes.to_i },
    platform_login_ip: { limit: 5, period: 15.minutes.to_i },
    platform_login_email: { limit: 10, period: 15.minutes.to_i },
    platform_mfa_ip: { limit: 10, period: 15.minutes.to_i },
    # Per operator, counted by the controller (layer 2): the body carries no email, and each login issues a new token.
    platform_mfa_staff: { limit: 10, period: 15.minutes.to_i },
    invitation_ip: { limit: 120, period: 15.minutes.to_i },
    # Per address it is loose: a whole clinic shares it. Per account, three mails an hour are sent and the rest are silent.
    password_reset_ip: { limit: 10, period: 1.hour.to_i },
    # Per signed-in person, counted by the controllers (layer 2).
    principal: { limit: 2000, period: 5.minutes.to_i },
    # Per API key, counted by the controllers (layer 2).
    api_key: { limit: 120, period: 1.minute.to_i },
    invite_user: { limit: 20, period: 1.hour.to_i },
    # Per signed-in person, counted by the controllers (layer 2): each one aggregates a whole period.
    reports: { limit: 30, period: 1.minute.to_i },
    # Per user, counted by the controllers that check a code (layer 2).
    user_totp: { limit: 10, period: 15.minutes.to_i },
    public_availability: { limit: 60, period: 1.minute.to_i },
    public_booking: { limit: 5, period: 10.minutes.to_i },
    public_manage: { limit: 10, period: 10.minutes.to_i },
    storage: { limit: 300, period: 1.minute.to_i },
    whatsapp_webhook: { limit: 600, period: 1.minute.to_i },
    not_found: { limit: 10, period: 5.minutes.to_i, ban: 1.hour.to_i }
  }.freeze
  # Relaxed in development (a developer mistypes the password more than 5 times); test is not limited.
  DEVELOPMENT_LIMITS = { catch_all: 100_000, login_ip: 1000, login_email: 1000, platform_login_ip: 1000, platform_login_email: 1000, platform_mfa_ip: 1000, platform_mfa_staff: 1000, invitation_ip: 1000, password_reset_ip: 1000, principal: 100_000, api_key: 100_000, invite_user: 1000, reports: 100_000, user_totp: 1000, public_availability: 100_000, public_booking: 100_000, public_manage: 100_000, storage: 100_000, whatsapp_webhook: 100_000, not_found: 100_000 }.freeze

  module_function

  # RATE_LIMIT_<RULE> (e.g. RATE_LIMIT_LOGIN_IP=20) changes the limit without a code deploy.
  def limit(rule)
    configured = ENV["RATE_LIMIT_#{rule.to_s.upcase}"]
    return Integer(configured) if configured.present?

    Rails.env.development? ? DEVELOPMENT_LIMITS.fetch(rule) : RULES.fetch(rule).fetch(:limit)
  end

  def period(rule) = RULES.fetch(rule).fetch(:period)

  # The CLIENT IP as ActionDispatch::RemoteIp resolves it (trusted proxies), not Rack::Request#ip. If resolving it raises
  # IpSpoofAttackError (contradictory forwarding headers) the peer address is used: a 500 would be worse.
  def ip(request)
    (request.env["action_dispatch.remote_ip"] || request.ip).to_s
  rescue ActionDispatch::RemoteIp::IpSpoofAttackError
    request.env["REMOTE_ADDR"].to_s
  end

  # IPv4 as is; IPv6 grouped by /64 (a client gets at least a /64, and rotating addresses inside it must not grant a new
  # limit each time).
  def client_key(request)
    address = IPAddr.new(ip(request))
    address.ipv6? && !address.ipv4_mapped? ? "#{address.mask(64)}/64" : address.to_s
  rescue IPAddr::InvalidAddressError
    ip(request)
  end

  def oversized_login?(request)
    (login?(request) || platform_login?(request) || password_reset?(request)) && (request.content_length.to_i > MAX_LOGIN_BODY_BYTES || request.get_header("HTTP_TRANSFER_ENCODING").present?)
  end

  def password_reset?(request) = request.post? && path_matches?(request, PASSWORD_RESET_PATH)

  def blocked_agent?(request)
    return false if probe?(request) || whatsapp_webhook?(request)

    agent = request.user_agent.to_s.scrub
    agent.strip.empty? || BLOCKED_AGENTS.match?(agent)
  end

  def probe?(request) = PROBE_PATHS.include?(request.path)

  def whatsapp_webhook?(request) = WHATSAPP_WEBHOOK_PATH.match?(request.path)

  # The company slug of an anonymous booking page or availability request, normalized as Tenancy::PublicDirectory does (strip
  # and downcase), or nil for any other path. HEAD counts too: Rails routes it to the GET endpoint.
  def public_availability_slug(request)
    public_slug(request, PUBLIC_AVAILABILITY_PATH) if request.get? || request.head?
  end

  # The company slug of an anonymous booking (POST), normalized the same way, or nil.
  def public_booking_slug(request)
    public_slug(request, PUBLIC_BOOKING_PATH) if request.post?
  end

  # The company slug of a change made from a signed appointment link, or of a search of its availability, normalized the
  # same way, or nil.
  def public_manage_slug(request)
    return public_slug(request, PUBLIC_MANAGE_AVAILABILITY_PATH) if request.get? || request.head?

    public_slug(request, PUBLIC_MANAGE_PATH) if request.post? || request.put? || request.delete?
  end

  def public_slug(request, pattern)
    pattern.match(normalized_path(request).to_s)&.captures&.first&.strip&.downcase
  end

  # The path as the router will resolve it (decoded, slashes squeezed), or nil if it cannot be decoded.
  def normalized_path(request)
    path = Rack::Utils.unescape_path(request.path).squeeze("/")
    path if path.valid_encoding?
  rescue ArgumentError
    nil
  end

  # Same normalization as the availability route: `/api//storage/…` reaches the proxy too, so it must be counted with it.
  def storage?(request)
    (request.get? || request.head?) && path_matches?(request, STORAGE_PATH)
  end

  def login?(request) = request.post? && LOGIN_PATH.match?(request.path)

  # On any other host these routes do not exist, and a limit of their own would give them away.
  def platform_login?(request) = request.post? && back_office?(request) && path_matches?(request, PLATFORM_LOGIN_PATH)

  def platform_mfa?(request) = request.post? && back_office?(request) && path_matches?(request, PLATFORM_MFA_PATH)

  def back_office?(request) = Api::BackofficeHost.matches?(ActionDispatch::Request.new(request.env))

  def invitation?(request) = path_matches?(request, INVITATION_PATH)

  def path_matches?(request, pattern) = pattern.match?(normalized_path(request).to_s)

  # Digest of the normalized email (as Identity::User does): the email is never stored in Redis. Only reads small JSON bodies.
  def login_email_digest(request)
    digest = email_digest(request) if login?(request)
    digest unless digest && Rack::Attack.cache.read(exemption_key(digest))
  end

  # For a while, one address is not counted by email: whoever just proved its inbox must get in even if someone keeps
  # failing on purpose. The limit per origin still applies.
  def exempt_login_email(email, period:)
    Rack::Attack.cache.write(exemption_key(digest_of(email)), 1, period.to_i)
  end

  def exemption_key(digest) = "login-exempt:#{digest}"

  def digest_of(email) = Digest::SHA256.hexdigest(email.strip.downcase)

  def platform_login_email_digest(request)
    email_digest(request) if platform_login?(request)
  end

  def email_digest(request)
    # Resolved as Rails does: its JSON synonyms (text/x-json, ...) reach the endpoint and must be counted too.
    return unless ActionDispatch::Request.new(request.env).media_type == "application/json"
    return unless request.content_length.to_i.between?(1, MAX_LOGIN_BODY_BYTES) # larger ones are rejected earlier (413)

    body = request.body.read(MAX_LOGIN_BODY_BYTES)
    request.body.rewind
    email = JSON.parse(body.to_s)["email"] if body.to_s.lstrip.start_with?("{")
    digest_of(email) if email.is_a?(String) && email.valid_encoding? && email.present?
  rescue JSON::ParserError
    nil
  end

  def ban_key(request) = "ban:not-found:#{client_key(request)}"

  # The stored value is when the block ends; it is compared with the clock in addition to Redis' TTL.
  def banned?(request) = Rack::Attack.cache.read(ban_key(request)).to_i > Time.now.to_i

  def throttled_response(request)
    data = request.env["rack.attack.match_data"]
    retry_after = (data[:period] - (data[:epoch_time] % data[:period])).to_i
    respond(request, code: "rate_limit.exceeded", retry_after:, limit: data[:limit])
  end

  def blocklisted_response(request)
    return request_too_large(request) if request.env["rack.attack.matched"] == "login/oversized"
    return agent_blocked(request) if request.env["rack.attack.matched"] == "agent/blocked"

    blocked_response(request)
  end

  # A real login is a few dozen bytes. A larger body (padding to push the email out of what is read and dodge the per-email
  # limit) is rejected unparsed, and so is Transfer-Encoding (unknown length).
  def request_too_large(request) = refusal(request, status: 413, code: "request.too_large")

  def agent_blocked(request) = refusal(request, status: 403, code: "request.blocked")

  def refusal(request, status:, code:)
    problem = Api::Problem.new(status:, code:, request: ActionDispatch::Request.new(request.env))
    body = problem.to_h.to_json
    [ status, { "Content-Type" => "#{Api::Problem::MEDIA_TYPE}; charset=utf-8", "Content-Length" => body.bytesize.to_s }, [ body ] ]
  end

  def blocked_response(request)
    until_epoch = Rack::Attack.cache.read(ban_key(request)).to_i
    retry_after = [ until_epoch - Time.now.to_i, 1 ].max
    respond(request, code: "rate_limit.blocked", retry_after:, limit: limit(:not_found))
  end

  def respond(request, code:, retry_after:, limit:)
    problem = Api::Problem.new(status: 429, code:, request: ActionDispatch::Request.new(request.env))
    body = problem.to_h.to_json
    headers = {
      "Content-Type" => "#{Api::Problem::MEDIA_TYPE}; charset=utf-8", "Content-Length" => body.bytesize.to_s,
      "Retry-After" => retry_after.to_s, "RateLimit-Limit" => limit.to_s, "RateLimit-Remaining" => "0", "RateLimit-Reset" => retry_after.to_s
    }
    [ 429, headers, [ body ] ]
  end

  # Counts per IP the responses for a NONEXISTENT ROUTE (ActionController::RoutingError, or unknown HTTP method) and writes
  # the block at the limit. Business 404s (invisible resource, inconsistent context) are NOT counted: a legitimate user
  # causes them and a whole clinic shares one IP. Sits just INSIDE Rack::Attack (it needs the app's response, which a
  # blocklist cannot see): the blocklist reads the mark written here. Rails leaves the exception in
  # `action_dispatch.exception` when delegating to the exceptions app; 404s a controller rescues do not leave it.
  class NotFoundTracker
    def initialize(app) = @app = app

    def call(env)
      response = @app.call(env)
      record(env) if Rack::Attack.enabled && [ 404, 405 ].include?(response.first) && routing_failure?(env) && !operator_traffic?(env)
      response
    end

    private

    ROUTING_ERRORS = [ ActionController::RoutingError, ActionController::UnknownHttpMethod ].freeze

    # A screen or dashboard left open with an expired session keeps asking: those 404s are not probing. The API is exempted
    # by prefix, not by real route, so a route that exists and an invented one are treated alike and neither is given away.
    def operator_traffic?(env)
      request = Rack::Attack::Request.new(env)
      return false unless RateLimiting.back_office?(request)

      OperatorTools.path?(env["PATH_INFO"]) || RateLimiting.path_matches?(request, PLATFORM_API_PATH)
    end

    def routing_failure?(env) = ROUTING_ERRORS.any? { |error| env["action_dispatch.exception"].is_a?(error) }

    def record(env)
      request = Rack::Attack::Request.new(env)
      count = Rack::Attack.cache.count("not-found:#{RateLimiting.client_key(request)}", RateLimiting.period(:not_found))
      return if count < RateLimiting.limit(:not_found)

      ban = RateLimiting::RULES.dig(:not_found, :ban)
      Rack::Attack.cache.write(RateLimiting.ban_key(request), Time.now.to_i + ban, ban)
    end
  end
end
