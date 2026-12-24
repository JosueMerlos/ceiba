require "rails_helper"

# A failed job's message ends up in the retry and dead sets, the log and Sentry: none may carry a customer's data.
RSpec.describe SafeJobError do
  let(:name) { "Juana Pérez" }
  let(:phone) { "+50588887777" }
  let(:email) { "juana@example.com" }

  def failing_job(&block)
    stub_const("FailingJob", Class.new do
      include Sidekiq::Job
      sidekiq_options tenant: false
      define_method(:perform) { block.call }
    end)
  end

  def error_of_job(&block)
    job = failing_job(&block)
    job.perform_async
    job.drain
    nil
  rescue StandardError => error
    error
  end

  def texts(error)
    chain = [ error ]
    chain << chain.last.cause while chain.last.cause
    chain.flat_map { |e| [ e.message, e.to_s, e.inspect, e.detailed_message, e.full_message(highlight: false) ] }.join("\n")
  end

  def expect_no_customer_data(error)
    expect(texts(error)).not_to include(name)
    expect(texts(error)).not_to include(phone)
    expect(texts(error)).not_to include(email)
  end

  it "un teléfono duplicado real no sale con el nombre ni el teléfono, y conserva la clase y la restricción" do
    organization = create(:organization)
    company = create_in(organization, :company)
    create_in(organization, :customer, company:, full_name: name, phone_e164: phone)

    error = error_of_job do
      # Past the model validation, so the database constraint is what refuses it.
      with_tenant(organization) { build(:customer, company:, organization:, full_name: name, phone_e164: phone).save!(validate: false) }
    end

    expect(error).to be_a(ActiveRecord::RecordNotUnique)
    expect(error.message).to include("23505", "uq_customers_company_phone")
    expect_no_customer_data(error)
  end

  it "una fila rechazada por PostgreSQL no sale en el error ni en su causa" do
    organization = create(:organization)
    existing = create_in(organization, :customer, company: create_in(organization, :company))

    error = error_of_job do
      with_tenant(organization) do
        ApplicationRecord.connection.execute(
          "UPDATE customers SET full_name = NULL, email = '#{email}', notes = '#{name} #{phone}' WHERE id = '#{existing.id}'"
        )
      end
    end

    expect(error).to be_a(ActiveRecord::NotNullViolation)
    expect_no_customer_data(error)
  end

  it "la respuesta del servidor de correo con el destinatario no sale" do
    error = error_of_job { raise Net::SMTPServerBusy, "450 4.2.1 <#{email}> mailbox busy" }

    expect(error).to be_a(Net::SMTPServerBusy)
    expect(error.message).to include("450")
    expect_no_customer_data(error)
  end

  it "un error de Ruby que cita el valor no lo lleva" do
    error = error_of_job { Integer(name) }

    expect(error).to be_a(ArgumentError)
    expect_no_customer_data(error)
  end

  it "un JSON ilegible no sale en el error" do
    error = error_of_job { JSON.parse("#{name} #{phone}") }

    expect(error).to be_a(JSON::ParserError)
    expect_no_customer_data(error)
  end

  it "un payload de evento inválido no sale en el error" do
    error = error_of_job { raise Events::InvalidPayload.new("appointments.booked", [ "phone: #{phone} #{name}" ]) }

    expect_no_customer_data(error)
  end

  it "un error propio de texto fijo conserva su mensaje" do
    error = error_of_job { raise Notifications::UnknownTemplate, "appointment_reminder" }

    expect(error.message).to eq('No hay plantilla "appointment_reminder" para ningún canal')
  end

  it "aun en un error permitido se filtran correos y teléfonos, sin alterar UUIDs ni fechas" do
    id = "01a2a644-1234-5678-9012-345678901234"
    error = error_of_job { raise Notifications::UnknownTemplate, "#{email} #{phone} 8888-7777 #{id} 2026-12-23 12:00" }

    expect(error.message).not_to include(email, phone, "8888-7777")
    expect(error.message).to include(id, "2026-12-23 12:00")
  end

  it "lo que Sidekiq guarda para reintentar está limpio" do
    error = error_of_job { raise "no se pudo avisar a #{name}" }

    expect(error.message).to start_with("[mensaje omitido")
    expect_no_customer_data(error)
  end
end
