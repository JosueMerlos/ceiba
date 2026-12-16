module Api
  module V1
    module Access
      # Branches of ONE company from the route, only those the principal can read (a company_manager sees all of the
      # company's; a branch_manager, their own).
      class BranchesController < ::Api::BaseController
        include ::Idempotency::Idempotent

        # The body is flat: Rails' wrapping would add a `branch` key the update reads as one the contract does not declare.
        wrap_parameters false

        route_context branch: :id

        # Authorization runs OUTSIDE the idempotency filter: a replayed response never runs the action, so authorizing in it
        # would fail verify_authorized and would skip the permission check for a principal whose access was revoked.
        before_action :authorize_creation, only: :create
        # Declared after Access::Authorization's around action: the idempotency key needs the tenancy context.
        idempotent :create, required: false

        def index
          branches = ::Tenancy::Directory.branches.where(company_id: Current.context.company.id)
          authorize branches, :index?, policy_class: ::Access::BranchPolicy
          branches = policy_scope(branches, policy_scope_class: ::Access::BranchPolicy::Scope)
          render_page(branches, serializer: ::Tenancy::BranchSerializer)
        end

        # The company comes from the route, never the body. The new branch has no weekly hours: it is closed until they are
        # configured.
        def create
          branch = ::Access::CreateBranch.call(company: Current.context.company, attributes: branch_params)
          render json: { data: ::Tenancy::BranchSerializer.new(branch).serializable_hash }, status: :created
        end

        def show
          branch = Current.context.branch
          authorize branch, :show?, policy_class: ::Access::BranchPolicy
          render json: { data: ::Tenancy::BranchSerializer.new(branch).serializable_hash }
        end

        # Name, address and phone only. `time_zone` and undeclared keys are read just so that sending them is refused.
        def update
          branch = Current.context.branch
          authorize branch, :update?, policy_class: ::Access::BranchPolicy
          branch = ::Access::UpdateBranch.call(branch:, attributes: update_params)
          render json: { data: ::Tenancy::BranchSerializer.new(branch).serializable_hash }
        end

        private

        # The permission is asked on the branch as it would be created, before anything is written.
        def authorize_creation
          authorize ::Tenancy::Directory.branches.new(company: Current.context.company), :create?, policy_class: ::Access::BranchPolicy
        end

        BRANCH_FIELDS = { name: String, time_zone: String, address: String, phone_e164: String }.freeze

        # An empty address or phone clears it: a blank string is never a valid stored value.
        def update_params
          typed = typed_params(BRANCH_FIELDS).to_h do |key, value|
            [ key, %i[address phone_e164].include?(key) ? value.presence : value ]
          end
          # A key the contract does not declare is refused by the update (422 on that key), never silently dropped.
          undeclared = request.request_parameters.keys.map(&:to_sym) - BRANCH_FIELDS.keys
          typed.merge(undeclared.index_with(nil))
        end

        # time_zone is required: an omitted key is validated as nil (422) instead of silently taking the column default.
        def branch_params = { time_zone: nil }.merge(typed_params(BRANCH_FIELDS))
      end
    end
  end
end
