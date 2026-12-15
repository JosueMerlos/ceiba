# Every HTTP call from the suite is stubbed: an unstubbed request (a provider API, a webhook) fails the example instead of
# reaching the network.
require "webmock/rspec"
