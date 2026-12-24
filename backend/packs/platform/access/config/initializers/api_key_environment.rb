# A wrong API_KEY_ENVIRONMENT must stop the boot, not the first key somebody creates.
Rails.application.config.after_initialize { Access::ApiKeys::Token.environment }
