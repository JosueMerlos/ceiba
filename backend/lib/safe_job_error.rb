require "sidekiq"

# Keeps personal data out of what a failed job leaves behind: the message travels to the retry and dead sets, the log and
# Sentry. A name cannot be recognized by any pattern, so messages are replaced by default; only errors whose text we
# write ourselves keep it, with emails and phones still filtered.
module SafeJobError
  # By name, so this file (loaded before autoloading) references no application constant.
  TRUSTED = %w[
    Events::UnknownEvent
    Events::UnknownSubscriber
    Notifications::DeliveryFailed
    Notifications::TemplateDataMissing
    Notifications::UnknownTemplate
    Notifications::WhatsappClient::RetryableError
    Observability::SentryTestJob::TestError
    RedisClient::ConnectionError
  ].freeze
  EMAIL = /[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"',;:]+/
  # E.164, or eight local digits; never a run inside a UUID, a timestamp or a longer identifier.
  PHONE = /(?<![\w.-])(?:\+\d{8,15}|\d{4}[ -]?\d{4})(?![\w.-])/
  FILTERED = "[filtrado]".freeze

  class Middleware
    include Sidekiq::ServerMiddleware

    def call(_job, _payload, _queue)
      yield
    rescue StandardError => error
      SafeJobError.scrub!(error)
      raise
    end
  end

  class << self
    # Rewrites the message of the SAME object and of its causes: the class (which decides retries) and the backtrace stay.
    def scrub!(error)
      seen = []
      while error && !error.frozen? && !seen.include?(error)
        seen << error
        rewrite(error, message_for(error))
        error = error.cause
      end
    end

    def message_for(error)
      return filter(error.message) if error.class.ancestors.any? { |ancestor| TRUSTED.include?(ancestor.name) }

      "[mensaje omitido#{technical_detail(error)}]"
    end

    private

    def rewrite(error, message)
      %i[message to_s detailed_message full_message].each do |method|
        error.define_singleton_method(method) { |*, **| message }
      end
    end

    def filter(text) = text.to_s.scrub.gsub(EMAIL, FILTERED).gsub(PHONE, FILTERED)

    # Codes and identifiers of the schema only: what locates the failure without quoting the data.
    def technical_detail(error)
      if (result = postgres_result(error))
        sqlstate = result.error_field(PG::Result::PG_DIAG_SQLSTATE)
        constraint = result.error_field(PG::Result::PG_DIAG_CONSTRAINT_NAME)
        ": SQLSTATE #{sqlstate}#{", restricción #{constraint}" if constraint}"
      elsif defined?(Net::SMTPError) && error.is_a?(Net::SMTPError)
        code = error.message[/\A\d{3}/]
        ": SMTP #{code}" if code
      end
    end

    def postgres_result(error)
      database_error = defined?(PG::Error) && [ error, error.cause ].grep(PG::Error).first
      database_error && database_error.result
    end
  end
end
