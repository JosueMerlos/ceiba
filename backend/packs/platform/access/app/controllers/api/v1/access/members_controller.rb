module Api
  module V1
    module Access
      class MembersController < ::Api::BaseController
        def index
          authorize ::Access::Membership, :index?, policy_class: ::Access::MembershipPolicy
          memberships = policy_scope(::Access::Membership, policy_scope_class: ::Access::MembershipPolicy::Scope)
          render json: { data: ::Access::Team::Directory.call(Current.principal, memberships:) }
        end
      end
    end
  end
end
