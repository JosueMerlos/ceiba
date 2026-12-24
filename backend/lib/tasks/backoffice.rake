namespace :backoffice do
  desc "Crea un operador de plataforma (STAFF_EMAIL y STAFF_NAME; la contraseña se pide sin eco)"
  task create_staff: :environment do
    require "io/console"
    email, full_name = ENV.values_at("STAFF_EMAIL", "STAFF_NAME")
    abort "Define STAFF_EMAIL y STAFF_NAME" if email.blank? || full_name.blank?

    # Never an argument or a variable: both end up in shell history and process listings.
    staff = Backoffice::CreateStaff.call(email:, full_name:, password: $stdin.getpass("Contraseña (mínimo 12 caracteres): "))
    puts "Operador creado: #{staff.email}. Activará el segundo factor en su primer ingreso."
  rescue ActiveRecord::RecordInvalid => error
    abort error.record.errors.full_messages.to_sentence
  end
end
