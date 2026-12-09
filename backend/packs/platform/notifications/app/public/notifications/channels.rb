module Notifications
  # The registered channels, by key. Lives in the application config (not a class ivar) so development reloads keep it;
  # registering a key again replaces it, so `config.to_prepare { Channels.register(...) }` is idempotent.
  module Channels
    KEYS = %w[email whatsapp].freeze
    STORE = Rails.application.config.x.notifications

    module_function

    def register(key, class_name)
      raise ArgumentError, "Canal desconocido: #{key.inspect} (canales: #{KEYS.join(', ')})" unless KEYS.include?(key.to_s)

      STORE.channels = registered.merge(key.to_s => class_name.to_s).freeze
    end

    def registered = STORE.channels || {}

    def all = registered.keys.map { |key| fetch(key) }

    def fetch(key) = registered.fetch(key.to_s) { raise ArgumentError, "Canal no registrado: #{key.inspect}" }.constantize.new
  end
end
