require "flipper"

module Backoffice
  # The Flipper adapter of one operator's request: every real change is recorded with its author, in the same transaction,
  # so a change that cannot be audited does not happen.
  class AuditedFlags < ::Flipper::Adapters::Wrapper
    def initialize(adapter, staff_id:)
      super(adapter)
      @staff_id = staff_id
    end

    def add(feature) = audited(feature, "add") { super }
    def remove(feature) = audited(feature, "remove") { super }
    def clear(feature) = audited(feature, "clear") { super }
    def enable(feature, gate, thing) = audited(feature, "enable", gate:, thing:) { super }
    def disable(feature, gate, thing) = audited(feature, "disable", gate:, thing:) { super }

    # The inherited delegation would write on the wrapped adapter and skip the audit.
    def import(source)
      ActiveRecord::Base.transaction(requires_new: true) do
        ::Flipper::Adapters::Sync::Synchronizer.new(self, self.class.from(source), raise: true).call
      end
      true
    end

    private

    # Re-adding an existing flag or enabling what is already enabled changes nothing and leaves no event.
    def audited(feature, operation, gate: nil, thing: nil)
      ActiveRecord::Base.transaction(requires_new: true) do
        before = state(feature)
        result = yield
        if state(feature) != before
          Audit.record_platform(
            action: "flipper.changed", staff_id: @staff_id,
            metadata: { flag: feature.key, operation:, gate: gate&.key&.to_s, value: thing&.value&.to_s }
          )
        end
        result
      end
    end

    # A copy: the memoizing adapter hands out the same sets it later changes in place.
    def state(feature) = [ adapter.features.include?(feature.key), adapter.get(feature).deep_dup ]
  end
end
