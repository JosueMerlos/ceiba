redis_config = { url: Rails.configuration.x.redis_url }
require Rails.root.join("lib/safe_job_error").to_s

Sidekiq.configure_server do |config|
  config.redis = redis_config
  # Outermost: it also cleans what the other middlewares raise.
  config.server_middleware { |chain| chain.prepend SafeJobError::Middleware }
end
Sidekiq.configure_client { |config| config.redis = redis_config }
