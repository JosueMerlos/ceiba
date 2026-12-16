module Tenancy
  # Edits a branch's name, address and phone. The time zone is chosen only when creating: the hours and appointments already
  # stored are read in it, so sending one is a validation error on `time_zone`. Expected failures are
  # Tenancy::ProvisioningFailed, like AddBranch, so the API answers the same 422 for the same form.
  #
  #   Tenancy::UpdateBranch.call(branch:, name: "Sucursal Centro", phone_e164: nil)
  class UpdateBranch
    def self.call(branch:, **attributes)
      attributes = attributes.symbolize_keys
      record = Branch.where(company_id: branch.company_id).find(branch.id)
      FailureTranslator.translating do
        # A creation-only attribute is a validation error (422), not an unknown key (ArgumentError).
        if attributes.key?(:time_zone)
          record.errors.add(:time_zone, :immutable)
          raise ActiveRecord::RecordInvalid, record
        end
        record.update!(AllowedAttributes.permit(attributes, AllowedAttributes::BRANCH_EDITABLE, :branch))
        record
      end
    end
  end
end
