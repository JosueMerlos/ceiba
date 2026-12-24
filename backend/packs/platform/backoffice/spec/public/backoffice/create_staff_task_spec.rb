require "rails_helper"
require "rake"
require "io/console"

RSpec.describe "rake backoffice:create_staff" do # rubocop:disable RSpec/DescribeClass
  before(:context) { Rails.application.load_tasks unless Rake::Task.task_defined?("backoffice:create_staff") } # rubocop:disable RSpec/BeforeAfterAll

  let(:task) { Rake::Task["backoffice:create_staff"] }

  around do |example|
    previous = ENV.values_at("STAFF_EMAIL", "STAFF_NAME")
    ENV["STAFF_EMAIL"], ENV["STAFF_NAME"] = "consola@ceiba.test", "Desde Consola"
    example.run
  ensure
    ENV["STAFF_EMAIL"], ENV["STAFF_NAME"] = previous
    task.reenable
  end

  it "crea el operador con la contraseña pedida sin eco, y no la imprime" do
    allow($stdin).to receive(:getpass).and_return("una-clave-bien-larga")

    expect { task.invoke }.to output(satisfy { |text| text.include?("consola@ceiba.test") && !text.include?("una-clave-bien-larga") }).to_stdout
    expect(Backoffice::Staff.find_by!(email: "consola@ceiba.test").totp_enabled_at).to be_nil
  end
end
