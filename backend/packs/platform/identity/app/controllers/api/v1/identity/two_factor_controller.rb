module Api
  module V1
    module Identity
      # Turning on the second factor of the panel. It asks for the current password: a stolen session must not be able to
      # enroll its own app and pass the checks that ask for a code.
      class TwoFactorController < ::Api::BaseController
        include ::Api::UserTotpThrottle

        reject_support_mode!
        before_action { response.set_header("Cache-Control", "no-store") }
        skip_authorization! reason: "el 2FA es de la propia cuenta, no de una organización", only: %i[create confirm]
        throttle_user_totp only: %i[create confirm]

        def create
          raise ::Identity::PasswordInvalid, "La contraseña no es correcta" unless ::Identity::UserTwoFactor.password?(user_id:, password: params[:password])

          enrollment = ::Identity::UserTwoFactor.start(user_id:, account: Current.principal.email)
          render json: { data: enrollment.to_h }
        end

        def confirm
          two_factor = ::Identity::UserTwoFactor
          raise ::Identity::TotpAlreadyEnabled, "El 2FA ya está activo" if two_factor.enabled?(user_id)
          raise ::Identity::TotpNotEnrolled, "Primero genere el código QR" unless two_factor.pending?(user_id)
          raise ::Identity::TotpInvalid, "El código no es válido" unless two_factor.confirm(user_id:, code: typed_params(totp_code: String)[:totp_code])

          head :no_content
        end

        private

        def user_id = Current.principal.id
      end
    end
  end
end
