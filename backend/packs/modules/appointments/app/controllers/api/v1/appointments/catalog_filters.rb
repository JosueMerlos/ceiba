module Api
  module V1
    module Appointments
      # The state filters a catalog listing accepts (services, professionals, resources): `archived=true` lists ONLY the archived,
      # `active` narrows to one state. Anything but "true" or "false" is a 400.
      module CatalogFilters
        private

        # Archived or not archived, then the `active` state if asked for.
        def filter_by_state(records)
          records = archived_filter ? records.archived : records.unarchived
          active_filter.nil? ? records : records.where(active: active_filter)
        end

        # nil when absent.
        def active_filter
          return @active_filter if defined?(@active_filter)

          @active_filter = boolean_param(:active)
        end

        # false when absent.
        def archived_filter = boolean_param(:archived) || false

        def boolean_param(name)
          raw = params[name]
          raise ActionController::BadRequest, "#{name} debe ser true o false" unless raw.nil? || %w[true false].include?(raw)

          raw.nil? ? nil : raw == "true"
        end
      end
    end
  end
end
