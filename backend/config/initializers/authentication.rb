# Rails in API mode (`config.api_only`) does NOT ship the cookies middleware: without it `cookies[...] = ...` emits no
# Set-Cookie and the session would never reach the browser. It is added explicitly (spec/config/authentication_config_spec.rb
# checks it). Rails session and flash stay out: the session is ours, in the database.
Rails.application.config.middleware.use ActionDispatch::Cookies

# Enforces the format of API mutations (JSON, no query string) before parsing and parameter logging.
require Rails.root.join("config/middleware/api_request_guard").to_s
Rails.application.config.middleware.use ApiRequestGuard

# `Secure` cookie with the `__Host-` prefix (Secure + Path=/ + no Domain, so a subdomain cannot overwrite it).
# HTTPS only: production and staging (RAILS_ENV=production); development and test are served over HTTP.
Rails.application.config.x.auth.secure_cookies = Rails.env.production?

# Whether a panel sign-in stops at the second factor for whoever has or must have one. Off until the panel can ask for
# the code.
Rails.application.config.x.auth.second_factor_at_login = false

# New passwords are looked up in a list of breached ones. Off in development, which also runs the browser tests.
Rails.application.config.x.auth.check_breached_passwords = !Rails.env.development?

# Active Storage mounts its own routes (direct uploads) that bypass Api::BaseController, so they would be open without a
# session. Nothing uses files yet: draw the routes, with authentication, once something needs them.
Rails.application.config.active_storage.draw_routes = false

# Origins from which the browser may mutate (Origin/Referer validation). EXPLICIT list: never derived from Host or
# X-Forwarded-Host, which a client reaching the app port directly can forge.
#   APP_ORIGINS  comma-separated origins (e.g. "https://app.ceiba.example"). Required in production and staging.
#   development  http://localhost:<PUBLIC_PORT|8080> (the compose proxy)
#   test         http://www.example.com (the request specs' host)
# Without a value in production the list is EMPTY and every mutation carrying an Origin is rejected (fail closed).
Rails.application.config.x.auth.allowed_origins =
  if ENV["APP_ORIGINS"].present?
    ENV["APP_ORIGINS"].split(",").map { |origin| origin.strip.delete_suffix("/").downcase }.compact_blank
  elsif Rails.env.test?
    [ "http://www.example.com" ]
  elsif Rails.env.development?
    [ "http://localhost:#{ENV.fetch('PUBLIC_PORT', '8080')}" ]
  else
    []
  end

# The back-office has its own origin (and host): the platform API accepts only this one, the rest of the API only the
# list above. One value, normalised like APP_ORIGINS.
#   BACKOFFICE_ORIGIN  e.g. "https://admin.ceiba.example". Without it in production the platform surface does not exist.
#   development        http://admin.localhost:<PUBLIC_PORT|8080> (the compose proxy)
#   test               http://admin.example.com
Rails.application.config.x.backoffice.origin =
  if ENV["BACKOFFICE_ORIGIN"].present?
    ENV["BACKOFFICE_ORIGIN"].strip.delete_suffix("/").downcase
  elsif Rails.env.test?
    "http://admin.example.com"
  elsif Rails.env.development?
    "http://admin.localhost:#{ENV.fetch('PUBLIC_PORT', '8080')}"
  end
