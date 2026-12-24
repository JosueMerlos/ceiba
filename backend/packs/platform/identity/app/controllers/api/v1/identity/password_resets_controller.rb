module Api
  module V1
    module Identity
      # Forgotten password. Public on purpose: whoever uses it cannot sign in.
      class PasswordResetsController < ::Api::BaseController
        skip_authentication! only: %i[create confirm]
        reject_support_mode!
        skip_authorization! reason: "restablecer la contraseña: la autoriza el token del enlace, no una sesión", only: %i[create confirm]

        # 202 and nothing else, with or without an account.
        def create
          ::Identity::RequestPasswordReset.call(email: params.expect(:email))
          head :accepted
        end

        def confirm
          token, password = params.expect(:token, :password)
          ::Identity::ResetPassword.call(token:, password:)
          head :no_content
        end
      end
    end
  end
end
