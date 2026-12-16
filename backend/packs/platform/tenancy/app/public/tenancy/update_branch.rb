module Tenancy
  # Edits a branch's name, address and phone. The time zone is chosen only when creating: the hours and appointments already
  # stored are read in it, so sending one is a validation error on `time_zone`; any other key outside the editable ones too. Expected failures are
  # Tenancy::ProvisioningFailed, like AddBranch, so the API answers the same 422 for the same form.
  #
  #   Tenancy::UpdateBranch.call(branch:, attributes: { name: "Sucursal Centro", phone_e164: nil })
  class UpdateBranch
    # `attributes` is a hash, not keywords: a key named like `branch` can never take the branch's place.
    def self.call(branch:, attributes:)
      attributes = attributes.to_h.symbolize_keys
      record = Branch.where(company_id: branch.company_id).find(branch.id)
      FailureTranslator.translating do
        # A creation-only or unknown attribute is a validation error on that key (422), not an ArgumentError: the API
        # refuses what it cannot apply instead of answering 200 without it.
        if attributes.key?(:time_zone)
          record.errors.add(:time_zone, :immutable)
          raise ActiveRecord::RecordInvalid, record
        end
        refuse_unknown!(attributes.keys - AllowedAttributes::BRANCH_EDITABLE)
        record.update!(AllowedAttributes.permit(attributes, AllowedAttributes::BRANCH_EDITABLE, :branch))
        record
      end
    end

    # Unknown keys are not attributes of the model, so their errors are built here with the shape FailureTranslator gives.
    def self.refuse_unknown!(keys)
      return if keys.empty?

      message = I18n.t("tenancy.provisioning_failed.not_editable")
      details = { branch: keys.index_with { [ message ] } }
      raise ProvisioningFailed.new(:invalid, I18n.t("tenancy.provisioning_failed.invalid", errors: "#{keys.join(', ')} #{message}"), details:)
    end
    private_class_method :refuse_unknown!
  end
end
