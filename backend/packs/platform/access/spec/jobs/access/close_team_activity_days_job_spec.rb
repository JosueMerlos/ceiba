require "rails_helper"

RSpec.describe Access::CloseTeamActivityDaysJob do
  it "es un job del sistema (tenant: false) de la cola low" do
    expect(described_class.get_sidekiq_options).to include("queue" => "low", "tenant" => false)
  end

  it "cierra los días vencidos" do
    allow(Access::TeamActivity).to receive(:close_days)

    described_class.new.perform

    expect(Access::TeamActivity).to have_received(:close_days)
  end

  it "se programa a diario en sidekiq-cron, de madrugada en Managua" do
    entry = Access::Schedule.jobs.fetch("access_close_team_activity_days")

    expect(entry).to include("class" => "Access::CloseTeamActivityDaysJob", "cron" => "20 7 * * *")
  end

  it "load! registra el job sin pisar los de otros packs", :redis do
    Identity::Schedule.load!
    Access::Schedule.load!

    expect(Sidekiq::Cron::Job.all.map(&:name)).to include("identity_purge_expired", "access_close_team_activity_days")
  ensure
    Sidekiq::Cron::Job.destroy_all!
  end
end
