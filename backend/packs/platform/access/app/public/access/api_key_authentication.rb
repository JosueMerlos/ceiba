module Access
  # Turns the token of a request into the principal that may act with it.
  #
  #   principal = Access::ApiKeyAuthentication.call(token)   # nil if the key does not work
  #   Access::ApiKeyAuthentication.record_use(principal)     # once the request is allowed in
  module ApiKeyAuthentication
    # `last_used_at` is written at most once a minute per key: no UPDATE on every request.
    TOUCH_INTERVAL = 1.minute

    module_function

    def call(token)
      key = ApiKeyLookup.call(token) or return

      Principal::ApiKey.new(id: key.id, organization_id: key.organization_id, scopes: key.scopes, last_used_at: key.last_used_at)
    end

    # Before the request's own context, which is read-only on GET.
    def record_use(principal)
      stale = Time.current - TOUCH_INTERVAL
      return if principal.last_used_at&.>(stale)

      organization = Tenancy::Directory.organization!(principal.organization_id)

      Tenancy.with_context(organization:, principal:) do
        # The condition is repeated in the UPDATE for requests that arrive together.
        ApiKey.where(id: principal.id).where("last_used_at IS NULL OR last_used_at <= ?", stale)
              .update_all(last_used_at: Time.current)
      end
    end
  end
end
