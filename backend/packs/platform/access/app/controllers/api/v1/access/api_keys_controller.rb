module Api
  module V1
    module Access
      # The organization's API keys. No `Idempotency-Key` on issuing: the stored response would keep the token for a day.
      class ApiKeysController < ::Api::BaseController
        reject_support_mode!
        before_action { response.set_header("Cache-Control", "no-store") }

        def index
          authorize ::Access::ApiKey, :index?, policy_class: ::Access::ApiKeyPolicy
          keys = policy_scope(::Access::ApiKey.active, policy_scope_class: ::Access::ApiKeyPolicy::Scope)
                 .order(Arel.sql("expires_at IS NOT NULL, created_at DESC")).to_a
          render json: { data: ::Access::ApiKeySerializer.new(keys, params: presentation(keys)).serializable_hash }
        end

        def create
          authorize ::Access::ApiKey.new, :create?, policy_class: ::Access::ApiKeyPolicy
          render_issued(::Access::ApiKeys::Create.call(actor: Current.principal, name: typed_params(name: String)[:name], scopes:))
        end

        def rotate
          authorize ::Access::ApiKey.find(params[:id]), :rotate?, policy_class: ::Access::ApiKeyPolicy
          render_issued(::Access::ApiKeys::Rotate.call(actor: Current.principal, id: params[:id]))
        end

        def destroy
          authorize ::Access::ApiKey.find(params[:id]), :destroy?, policy_class: ::Access::ApiKeyPolicy
          ::Access::ApiKeys::Revoke.call(actor: Current.principal, id: params[:id])
          head :no_content
        end

        private

        # `typed_params` rejects arrays, so the list is read here.
        def scopes
          raw = request.request_parameters["scopes"]
          return [] if raw.nil?
          raise ActionController::BadRequest, "scopes must be a list of strings" unless raw.is_a?(Array) && raw.all?(String)

          raw.uniq
        end

        def render_issued(issued)
          params = presentation(::Access::ApiKey.active.to_a, fresh: issued.key).merge(token: issued.token)
          render json: { data: ::Access::IssuedApiKeySerializer.new(issued.key, params:).serializable_hash }, status: :created
        end

        def presentation(active, fresh: nil)
          sole = active.sole if active.one?
          keys = [ *active, fresh ].compact
          { names: ::Identity::UserDirectory.summaries(keys.map(&:created_by_user_id).uniq), rotatable_id: (sole.id if sole && sole.expires_at.nil?) }
        end
      end
    end
  end
end
