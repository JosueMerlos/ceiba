module Api
  module V1
    module Appointments
      # Weekly hours of the route's branch, of a professional assigned to it or of one of its resources (see BranchOwner). GET
      # lists the owner's slots in THIS branch; PUT replaces all of them at once.
      class SchedulesController < ::Api::BaseController
        include ::Modules::RequiresModule
        include BranchOwner

        requires_module :appointments

        MAX_SLOTS = 100
        SLOT_KEYS = %w[weekday starts_at_local ends_at_local].freeze
        private_constant :MAX_SLOTS, :SLOT_KEYS

        def show
          authorize owner, :show?, policy_class: ::Appointments::SchedulePolicy
          slots = branch_slots.to_a
          return render_slots(slots) unless owner.is_a?(::Appointments::Professional)

          render json: { data: serialize(slots), meta: effective_hours(slots) }
        end

        def update
          authorize owner, :update?, policy_class: ::Appointments::SchedulePolicy
          render_slots(::Appointments::Staff::ReplaceSchedule.call(owner:, branch_id:, slots: slots_param))
        end

        private

        def branch_slots = ::Appointments::WeeklySchedule.where(branch_id:).owned_by(owner).order(:weekday, :starts_at_local)

        def render_slots(slots) = render json: { data: serialize(slots) }

        def serialize(slots) = ::Appointments::WeeklyScheduleSerializer.new(slots).serializable_hash

        # Only the professional's own hours cut by the branch's: what the branch covers and what it keeps closed, never the rest
        # of the branch's week (a professional may read this without permission to read the branch's hours).
        def effective_hours(slots)
          fit = ::Appointments::Staff::BranchFit
          branch = ::Appointments::WeeklySchedule.where(branch_id:, owner_type: "branch").map { fit.of(it) }
          split = fit.split(slots.map { fit.of(it) }, branch)
          { effective: spans(split.effective), branch_closed: spans(split.branch_closed) }
        end

        def spans(list) = list.map { { weekday: it.weekday, starts_at_local: clock(it.starts_minute), ends_at_local: clock(it.ends_minute) } }

        def clock(minute) = format("%02d:%02d", *minute.divmod(60))

        # Required, and every slot an object of exactly the three fields with the right types: typed_params only checks the container.
        def slots_param
          slots = typed_params(slots: Array)[:slots]
          raise ActionController::BadRequest, "slots es obligatorio y debe ser una lista" if slots.nil?
          raise ActionController::BadRequest, "slots admite hasta #{MAX_SLOTS} franjas" if slots.size > MAX_SLOTS
          raise ActionController::BadRequest, "cada franja lleva weekday (entero) y starts_at_local y ends_at_local (texto HH:MM)" unless slots.all? { well_formed?(it) }

          slots
        end

        def well_formed?(slot)
          slot.is_a?(Hash) && slot.keys.sort == SLOT_KEYS.sort && slot["weekday"].is_a?(Integer) &&
            %w[starts_at_local ends_at_local].all? { slot[it].is_a?(String) && slot[it].length <= 16 && !slot[it].include?("\u0000") }
        end
      end
    end
  end
end
