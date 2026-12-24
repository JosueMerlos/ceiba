require "sidekiq"

module SafeJobError
  class Middleware
    include Sidekiq::ServerMiddleware

    def call(_job, _payload, _queue) = yield
  end
end
