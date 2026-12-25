module Access
  # Scheduled tasks of the pack (sidekiq-cron), loaded when the Sidekiq process boots. `load_from_hash` (without !) adds
  # or updates without deleting other packs' tasks.
  module Schedule
    JOBS = {
      # 07:20 UTC is past midnight in Central America.
      "access_close_team_activity_days" => { "class" => "Access::CloseTeamActivityDaysJob", "cron" => "20 7 * * *",
                                             "description" => "Guarda el conteo de uso diario del equipo y borra las marcas" }
    }.freeze

    module_function

    def jobs = JOBS

    def load! = Sidekiq::Cron::Job.load_from_hash(JOBS.deep_dup)
  end
end
