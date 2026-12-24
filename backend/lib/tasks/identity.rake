namespace :identity do
  desc "Apaga el 2FA de un usuario del panel: EMAIL=... OPERATOR=... REASON=..."
  task reset_two_factor: :environment do
    Identity::ResetTwoFactor.call(email: ENV.fetch("EMAIL"), operator: ENV.fetch("OPERATOR"), reason: ENV.fetch("REASON"))
    puts "Segundo factor apagado y sesiones cerradas. La persona lo activa de nuevo al ingresar."
  end
end
