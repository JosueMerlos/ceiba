module Access
  # How many people of each business used the panel each day. Who did is kept only until that day ends: the daily task
  # turns the marks into a count and deletes them. Days are the business's own, on its wall clock.
  module TeamActivity
    # The mark's foreign key locks the organization's row: a person's request never waits for who holds it.
    LOCK_TIMEOUT_MS = 200

    module_function

    # Once a day per person and organization. It never fails the request that triggered it.
    def record(organization_id:, user_id:, now: Time.current)
      key = "access/team_activity/#{organization_id}/#{user_id}"
      return if Rails.cache.exist?(key)

      organization = Tenancy::Directory.organization!(organization_id)
      zone = nil
      keeping_log_context do
        Tenancy.with_context(organization:) do
          zone = Tenancy::BusinessTimeZone.for_organization
          mark(user_id, now.in_time_zone(zone).to_date)
        end
      end
      # Written only after the mark is stored; it expires when the business's day ends.
      Rails.cache.write(key, true, expires_in: now.in_time_zone(zone).tomorrow.beginning_of_day - now)
    rescue StandardError => error
      Rails.error.report(error, handled: true, context: { organization_id: })
    end

    # Turns the marks of the ended days into counts, organization by organization, suspended ones included.
    def close_days(now: Time.current)
      Tenancy.each_operating_organization do |organization|
        Tenancy.with_context(organization:) { close(now.in_time_zone(Tenancy::BusinessTimeZone.for_organization).to_date - 1) }
      end
    end

    # { day => people or nil (partial day) } of the days with anything recorded. Must run inside a tenant context.
    def daily_counts(from:, to:)
      counts = TeamActivityMark.where(day: from..to).group(:day).count
      # Until the first close, the oldest marked day is the one recording started: a partial count would mislead.
      unless TeamActivityDay.exists?
        first = TeamActivityMark.minimum(:day)
        counts[first] = nil if counts.key?(first)
      end
      counts.merge(TeamActivityDay.where(day: from..to).pluck(:day, :people_count).to_h)
    end

    # The request's log line names the company and branch of its own context, not the one opened here for the mark.
    def keeping_log_context(&)
      log = Observability::LogContext
      log.set(organization_id: log.organization_id, company_id: log.company_id, branch_id: log.branch_id, &)
    end

    def mark(user_id, day)
      return if TeamActivityMark.exists?(user_id:, day:)

      TeamActivityMark.transaction(requires_new: true) do
        connection = TeamActivityMark.lease_connection
        previous = connection.select_value("SELECT current_setting('lock_timeout')")
        connection.execute("SELECT set_config('lock_timeout', '#{LOCK_TIMEOUT_MS}ms', true)")
        TeamActivityMark.create!(user_id:, day:)
        connection.execute("SELECT set_config('lock_timeout', #{connection.quote(previous)}, true)")
      end
    rescue ActiveRecord::RecordNotUnique
      # Another request of the same person marked it first.
    end

    # Counting and deleting the same rows in one transaction: running it again changes nothing, and a late mark of a
    # closed day is deleted without touching its count.
    def close(yesterday)
      ended = TeamActivityMark.where(day: ..yesterday).lock.pluck(:id, :day)
      counts = ended.map(&:last).tally
      days_to_close(counts, yesterday).each { |day, people_count| TeamActivityDay.create!(day:, people_count:) }
      TeamActivityMark.where(id: ended.map(&:first)).delete_all
    end

    # A day without marks after the first close is a day nobody used it: zero, not "no data". So the first close stores a
    # day even for a business nobody has opened: from there on its zeros count.
    def days_to_close(counts, yesterday)
      last = TeamActivityDay.maximum(:day)
      return ((last + 1)..yesterday).map { |day| [ day, counts.fetch(day, 0) ] } if last
      first = [ counts.keys.min, yesterday ].compact.min
      [ [ first, nil ] ] + ((first + 1)..yesterday).map { |day| [ day, counts.fetch(day, 0) ] }
    end

    private_class_method :keeping_log_context, :mark, :close, :days_to_close
  end
end
