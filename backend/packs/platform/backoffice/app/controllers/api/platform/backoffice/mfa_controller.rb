module Api
  module Platform
    module Backoffice
      class MfaController < ::Api::Platform::BaseController
        include SessionResponse
        include SecondFactorThrottle

        platform_auth_endpoint!(only: :create, session: :pending)
        throttle_second_factor only: :create

        def create
          codes = typed_params(totp_code: String, backup_code: String).compact_blank
          raise ActionController::BadRequest, "Envíe totp_code o backup_code" unless codes.size == 1

          render_signed_in(::Backoffice::VerifyMfa.call(
            pending: Current.session.record, totp_code: codes[:totp_code], backup_code: codes[:backup_code],
            ip: request.remote_ip, user_agent: Current.user_agent
          ))
        end
      end
    end
  end
end
