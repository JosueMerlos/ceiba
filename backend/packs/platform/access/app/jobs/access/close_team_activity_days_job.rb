module Access
  # Daily: keeps the count of each ended day and deletes who it was. It works organization by organization.
  class CloseTeamActivityDaysJob
    include Sidekiq::Job

    sidekiq_options queue: "low", tenant: false

    def perform = TeamActivity.close_days
  end
end
