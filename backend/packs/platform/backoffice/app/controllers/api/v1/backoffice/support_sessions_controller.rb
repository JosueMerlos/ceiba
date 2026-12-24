module Api
  module V1
    module Backoffice
      # The panel's side of support mode: redeem the handoff, show what session this is, leave.
      class SupportSessionsController < ::Api::BaseController
        include SupportAuthentication

        skip_authorization! reason: "abre, muestra y cierra la propia sesión de soporte del operador; no toca recursos de la organización",
          only: %i[create show destroy]
        before_action :authenticate_support_session!, only: %i[show destroy]

        def create
          code = params.expect(:handoff_token)
          access, token = ::Backoffice::RedeemSupportCode.call(code:, previous_token: cookies[::Backoffice::SupportAccess.cookie.name])
          ::Backoffice::SupportAccess.cookie.write(cookies, token, expires_at: access.grant.expires_at)
          render_session(access, status: :created)
        end

        def show = render_session(@support)

        def destroy
          ::Backoffice::RevokeSupportGrant.call(grant: @support.grant, by_staff_id: @support.grant.staff_id)
          ::Backoffice::SupportAccess.cookie.clear(cookies)
          head :no_content
        end

        private

        def render_session(access, status: :ok)
          organization = ::Tenancy::Directory.organization!(access.grant.organization_id)
          response.headers["Cache-Control"] = "no-store"
          render json: { data: {
            grant_id: access.grant.id, organization: { id: organization.id, name: organization.name }, reason: access.grant.reason,
            expires_at: access.grant.expires_at.iso8601, csrf_token: access.csrf_token,
            backoffice_url: "#{Rails.configuration.x.backoffice.origin}/organizaciones/#{organization.id}"
          } }, status:
        end
      end
    end
  end
end
