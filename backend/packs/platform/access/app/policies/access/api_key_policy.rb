module Access
  # API keys belong to the organization as a whole.
  class ApiKeyPolicy < BasePolicy
    PERMISSION = "platform.api_key.manage".freeze

    def index? = can?(PERMISSION, Access::Scope.organization(Current.context.organization.id))
    alias_method :create?, :index?
    alias_method :rotate?, :index?
    alias_method :destroy?, :index?

    class Scope < BasePolicy::Scope
      def resolve = reach(PERMISSION).organization? ? scope : scope.none
    end
  end
end
