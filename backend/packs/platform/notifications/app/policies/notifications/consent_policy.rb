module Notifications
  # A customer's consents are part of their record: reading them asks for platform.customer.read and recording or
  # withdrawing one for platform.customer.update, at the scope of the branch the staff acts from (as customers do).
  class ConsentPolicy < Access::BasePolicy
    def index? = can?("platform.customer.read", context_scope(:branch))
    def create? = can?("platform.customer.update", context_scope(:branch))
    def destroy? = can?("platform.customer.update", context_scope(:branch))
  end
end
