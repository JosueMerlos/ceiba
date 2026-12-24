require "rails_helper"

RSpec.describe Identity::PurgeExpiredJob do
  it "es un job del sistema (tenant: false) de la cola low" do
    expect(described_class.get_sidekiq_options).to include("queue" => "low", "tenant" => false)
  end

  it "el job borra lo vencido" do
    user = create(:user)
    Identity::PasswordReset.issue!(user:, now: 30.days.ago)

    expect { described_class.new.perform }.to change(Identity::PasswordReset, :count).from(1).to(0)
  end

  it "se programa a diario, de madrugada, en sidekiq-cron" do
    entry = Identity::Schedule.jobs.fetch("identity_purge_expired")

    expect(entry).to include("class" => "Identity::PurgeExpiredJob", "cron" => "47 3 * * *")
  end

  it "load! registra el job sin pisar los de otros packs", :redis do
    Idempotency::Schedule.load!
    Identity::Schedule.load!

    expect(Sidekiq::Cron::Job.all.map(&:name)).to include("idempotency_purge_expired", "identity_purge_expired")
  ensure
    Sidekiq::Cron::Job.destroy_all!
  end
end
