# With the limits on, a request without a user agent is refused. Every client in the suite identifies itself like a browser
# unless the example sends its own (an empty one included).
module BrowserUserAgent
  def process(method, path, headers: nil, **options)
    headers = (headers || {}).to_h
    headers = headers.merge("User-Agent" => "Mozilla/5.0 (RSpec)") if Rack::Attack.enabled && headers.keys.none? { |key| key.to_s.casecmp?("User-Agent") || key == "HTTP_USER_AGENT" }
    super
  end
end

ActionDispatch::Integration::Session.prepend(BrowserUserAgent)
