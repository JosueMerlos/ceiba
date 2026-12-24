module Api
  module Platform
    module Backoffice
      class MfaEnrollmentsController < ::Api::Platform::BaseController
        include SessionResponse
        include SecondFactorThrottle

        platform_auth_endpoint!(only: %i[create confirm], session: :pending)
        throttle_second_factor only: :confirm

        def create
          enrollment = ::Backoffice::StartEnrollment.call(staff: Current.session.record.staff)
          render json: { data: enrollment.to_h }
        end

        def confirm
          totp_code = typed_params(totp_code: String)[:totp_code]
          raise ActionController::BadRequest, "Envíe totp_code" if totp_code.blank?

          render_signed_in(::Backoffice::ConfirmEnrollment.call(
            pending: Current.session.record, totp_code:, ip: request.remote_ip, user_agent: request.user_agent
          ))
        end
      end
    end
  end
end
