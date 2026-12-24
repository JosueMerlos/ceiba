module Api
  module V1
    module Identity
      # The code asked at sign-in: from the app, or one of the backup codes.
      class SecondFactorsController < ::Api::BaseController
        include ::Identity::PendingSignInRequired

        skip_authorization! reason: "segundo paso del propio ingreso: todavía no hay sesión ni recurso de una organización", only: %i[create destroy]

        # Guesses are counted per account, not per address: a whole clinic may share one.
        throttle_user_totp only: :create, by: -> { pending.user_id }

        def create
          codes = typed_params(totp_code: String, backup_code: String)
          open_session_after do
            two_factor = ::Identity::UserTwoFactor
            next two_factor.redeem_backup_code(user_id: pending.user_id, code: codes[:backup_code]) if codes[:backup_code]

            two_factor.verify(user_id: pending.user_id, code: codes[:totp_code])
          end
        end

        def destroy
          pending.abandon!
          ::Api::SessionCookie.clear(cookies)
          head :no_content
        end
      end
    end
  end
end
