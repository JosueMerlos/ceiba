module Access
  # API keys belong to the organization as a whole.
  class ApiKeyPolicy < BasePolicy
    def index? = can?("platform.api_key.manage", Access::Scope.organization(Current.context.organization.id))
    alias_method :create?, :index?
    alias_method :rotate?, :index?
    alias_method :destroy?, :index?

    class Scope < BasePolicy::Scope
      def resolve = reach("platform.api_key.manage").organization? ? scope : scope.none
    end
  end
end
