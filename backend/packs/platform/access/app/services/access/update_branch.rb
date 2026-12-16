module Access
  # Edits a branch and audits `branch.updated` in the same savepoint. Like `branch.created`, only non-personal values are
  # recorded: the name before and after, and which fields changed (never the address or phone themselves).
  module UpdateBranch
    AUDITED_FIELDS = %w[name].freeze

    module_function

    def call(branch:, attributes:)
      ApplicationRecord.transaction(requires_new: true) do
        before = branch.attributes.slice(*AUDITED_FIELDS)
        updated = ::Tenancy::UpdateBranch.call(branch:, **attributes)
        changed = updated.saved_changes.keys - %w[updated_at]
        # A request that changes nothing is not audited.
        next updated if changed.empty?

        Audit.record(action: "branch.updated", subject: updated, before:, after: updated.attributes.slice(*AUDITED_FIELDS),
                     metadata: { "changed" => changed })
        updated
      end
    end
  end
end
