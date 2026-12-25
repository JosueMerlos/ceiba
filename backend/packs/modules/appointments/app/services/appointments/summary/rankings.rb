module Appointments
  module Summary
    # Who and what got the most attended appointments. Archived and paused records stay: the history is theirs.
    module Rankings
      TOP_SERVICES = 5
      TOP_PROFESSIONALS = 4
      Row = Data.define(:id, :name, :attended)

      module_function

      def services(completed:, company:)
        lines = AppointmentService.where(company_id: company.id, appointment_id: completed.select(:id))
        counts = lines.group(:service_id).distinct.count(:appointment_id)
        top(counts, Service.where(company_id: company.id, id: counts.keys).pluck(:id, :name).to_h, TOP_SERVICES)
      end

      def professionals(completed:, company:)
        counts = completed.group(:professional_id).count
        top(counts, Professional.where(company_id: company.id, id: counts.keys).pluck(:id, :display_name).to_h, TOP_PROFESSIONALS)
      end

      # Every branch of the scope, so a quiet one shows its zero; an inactive one only when it has something to show.
      def branches(completed:, branches:)
        counts = completed.group(:branch_id).count
        listed = branches.select { it.status == "active" || counts.key?(it.id) }
        sort(listed.map { Row.new(id: it.id, name: it.name, attended: counts.fetch(it.id, 0)) })
      end

      def top(counts, names, limit)
        sort(counts.map { |id, attended| Row.new(id:, name: names.fetch(id), attended:) }).first(limit)
      end

      def sort(rows) = rows.sort_by { [ -it.attended, it.name, it.id ] }
      private_class_method :top, :sort
    end
  end
end
