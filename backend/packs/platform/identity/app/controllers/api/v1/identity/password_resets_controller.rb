module Api
  module V1
    module Identity
      # Forgotten password. Public on purpose: whoever uses it cannot sign in.
      class PasswordResetsController < ::Api::BaseController
        skip_authentication! only: %i[create lookup confirm]
        reject_support_mode!
        skip_authorization! reason: "restablecer la contraseña: la autoriza el token del enlace, no una sesión", only: %i[create lookup confirm]

        # 202 and nothing else, with or without an account.
        def create
          typed_params(email: String)
          ::Identity::RequestPasswordReset.call(email: params.expect(:email))
          head :accepted
        end

        # For the screen to say whose password it is. It spends nothing.
        def lookup
          response.set_header("Cache-Control", "no-store")
          typed_params(token: String)
          render json: { data: { email: ::Identity::ResetPassword.account_of(params.expect(:token)) } }
        end

        def confirm
          typed_params(token: String, password: String)
          token, password = params.expect(:token, :password)
          ::Identity::ResetPassword.call(token:, password:)
          head :no_content
        end
      end
    end
  end
end
