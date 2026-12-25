module Tenancy
  # `after_change` for a change of an organization whose effects plug in from packs that tenancy cannot call. The class
  # that extends it says where they are kept with `hooks_key`.
  module ChangeHooks
    # Kept in the application config for the same reason as the provisioning hooks: the classes reload in development.
    STORE = Rails.application.config.x.tenancy

    # Registering again under the same key replaces the hook.
    def after_change(callable, key:)
      STORE[hooks_key] = (STORE[hooks_key] || {}).merge(key => callable).freeze
    end

    def hooks = (STORE[hooks_key] || {}).values
  end
end
