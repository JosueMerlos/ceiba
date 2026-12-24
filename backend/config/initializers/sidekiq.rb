redis_config = { url: Rails.configuration.x.redis_url }
require Rails.root.join("lib/safe_job_error").to_s

Sidekiq.configure_server { |config| config.redis = redis_config }
Sidekiq.configure_client { |config| config.redis = redis_config }
