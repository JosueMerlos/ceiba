# Every HTTP call from the suite is stubbed: an unstubbed request (a provider API, a webhook) fails the example instead of
# reaching the network.
require "webmock/rspec"

# The breached-password lookup answers "not found" unless a spec says otherwise.
RSpec.configure do |config|
  config.before { stub_request(:get, %r{\Ahttps://api\.pwnedpasswords\.com/range/}).to_return(body: "#{'0' * 35}:0\r\n") }
end
