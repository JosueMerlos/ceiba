module Api
  module Platform
    module Backoffice
      # Support grants: any operator sees and revokes them; only their owner takes one to the panel.
      class SupportGrantsController < ::Api::Platform::BaseController
        def index
          organization = ::Tenancy::Directory.organization!(params[:organization_id])
          rows, page = ::Backoffice::SupportGrantHistory.page(organization_id: organization.id, viewer_id: staff_id, after: params[:after])
          render json: { data: rows, page: }
        end

        def create
          reason, duration_minutes = params.expect(:reason, :duration_minutes)
          raise ActionController::BadRequest, "reason debe ser texto y duration_minutes un número" unless
            reason.is_a?(String) && reason.valid_encoding? && reason.exclude?("\u0000") && duration_minutes.is_a?(Integer)

          grant = ::Backoffice::OpenSupportGrant.call(staff_id:, organization_id: params[:organization_id], reason:, duration_minutes:)
          render json: { data: { id: grant.id, expires_at: grant.expires_at.iso8601 } }, status: :created
        end

        def destroy
          ::Backoffice::RevokeSupportGrant.call(grant: ::Backoffice::AccessGrant.find(params[:id]), by_staff_id: staff_id)
          head :no_content
        end

        def handoff
          grant = ::Backoffice::AccessGrant.current.find_by!(id: params[:id], staff_id:)
          code = SecureRandom.urlsafe_base64(32)
          expires_at = ::Backoffice::SupportSession::CODE_LIFETIME.from_now
          ::Backoffice::SupportSession.create!(grant:, platform_session_id: Current.session.record.id,
                                               code_digest: ::Backoffice::SupportSession.digest(code), code_expires_at: expires_at)
          # In the fragment: it never reaches a server log.
          url = "#{Rails.configuration.x.auth.allowed_origins.first}/soporte##{code}"
          render json: { data: { handoff_token: code, expires_at: expires_at.iso8601, url: } }, status: :created
        end

        private

        def staff_id = Current.principal.id
      end
    end
  end
end
