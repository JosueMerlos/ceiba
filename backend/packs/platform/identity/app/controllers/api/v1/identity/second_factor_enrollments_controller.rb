module Api
  module V1
    module Identity
      # Turning the second factor on as part of signing in, for whoever must have it and does not yet.
      class SecondFactorEnrollmentsController < ::Api::BaseController
        include ::Identity::PendingSignInRequired

        skip_authorization! reason: "segundo paso del propio ingreso: todavía no hay sesión ni recurso de una organización", only: %i[create confirm]

        throttle_user_totp only: %i[create confirm], by: -> { pending.user_id }

        def create
          enrollment = ::Identity::UserTwoFactor.start(user_id: pending.user_id, account: pending.email)
          render json: { data: enrollment.to_h.merge(enabled: false) }
        end

        def confirm
          two_factor = ::Identity::UserTwoFactor
          raise ::Identity::TotpAlreadyEnabled, "El 2FA ya está activo" if two_factor.enabled?(pending.user_id)
          raise ::Identity::TotpNotEnrolled, "Primero genere el código QR" unless two_factor.pending?(pending.user_id)

          code = typed_params(totp_code: String)[:totp_code]
          open_session_after { two_factor.confirm(user_id: pending.user_id, code:) }
        end
      end
    end
  end
end
