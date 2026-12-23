module Api
  # The panel session cookie (see Api::HostCookie for its attributes).
  module SessionCookie
    BASE_NAME = "ceiba_session".freeze
    HOST_PREFIX = HostCookie::PREFIX
    COOKIE = HostCookie.new(BASE_NAME)

    module_function

    def secure? = COOKIE.secure?

    def name = COOKIE.name

    def attributes = COOKIE.attributes

    def write(cookies, token, expires_at:) = COOKIE.write(cookies, token, expires_at:)

    def clear(cookies) = COOKIE.clear(cookies)
  end
end
