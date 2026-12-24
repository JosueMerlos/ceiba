# The dashboards served to operators outside /api. Read by the routes, their Rack wrappers and two middlewares, which
# must load it before autoloading exists. The proxy and the back-office links repeat the paths.
module OperatorTools
  SIDEKIQ = "/sidekiq".freeze
  FLIPPER = "/flipper".freeze
  PATH = %r{\A(#{SIDEKIQ}|#{FLIPPER})(/|\z)}

  def self.path?(path) = PATH.match?(path)
end
