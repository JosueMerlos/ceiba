require "rails_helper"

RSpec.describe Identity::BreachedPassword do
  let(:password) { "password123456" }
  let(:sha1) { Digest::SHA1.hexdigest(password).upcase }
  let(:range) { "https://api.pwnedpasswords.com/range/#{sha1[0, 5]}" }

  around do |example|
    enabled = Rails.configuration.x.auth.check_breached_passwords
    Rails.configuration.x.auth.check_breached_passwords = true
    example.run
  ensure
    Rails.configuration.x.auth.check_breached_passwords = enabled
  end

  def answer(body) = stub_request(:get, range).to_return(body:)

  it "reconoce una contraseña filtrada enviando solo los 5 primeros caracteres de su huella", :aggregate_failures do
    lookup = answer("0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n#{sha1[5..]}:42\r\n")

    expect { described_class.ensure_safe!(password) }.to raise_error(Identity::PasswordBreached)
    expect(lookup).to have_been_requested.once
  end

  it "acepta la que no aparece, y la línea de relleno con cero apariciones no cuenta" do
    answer("#{sha1[5..]}:0\r\n")

    expect { described_class.ensure_safe!(password) }.not_to raise_error
  end

  {
    "tarda demasiado" => -> { it.to_timeout },
    "responde un 500" => -> { it.to_return(status: 500) },
    "responde algo que no es la lista" => -> { it.to_return(body: "<html>mantenimiento</html>") },
    "no se puede conectar" => -> { it.to_raise(SocketError) }
  }.each do |failure, stub|
    it "cuando el servicio #{failure}, deja pasar y lo registra sin la contraseña ni su huella", :aggregate_failures do
      stub.call(stub_request(:get, range))
      allow(Rails.logger).to receive(:warn)

      expect { described_class.ensure_safe!(password) }.not_to raise_error
      expect(Rails.logger).to have_received(:warn) do |line|
        expect(line).to include("breached_password.unavailable")
        expect(line).not_to include(password, sha1[0, 5])
      end
    end
  end

  it "apagada por configuración no llama a nadie" do
    Rails.configuration.x.auth.check_breached_passwords = false

    described_class.ensure_safe!(password)

    expect(a_request(:get, /pwnedpasswords/)).not_to have_been_made
  end
end
