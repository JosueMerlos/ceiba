module Modules
  # What a module reports about one week of one company, starting on the Monday `from`. Counts only, never a record: the
  # platform reads it across organizations. A module that provides it declares `weekly_metrics` in its manifest, naming a
  # class with `call(company:, from:, to:, time_zone:)` that returns one per week, zeros included.
  WeeklyCounts = Data.define(:from, :finished, :no_shows, :created, :online, :reminded, :confirmed)
end
