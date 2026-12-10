# When the staff member who confirmed a customers batch declared holding the evidence of its customers' consent. Nullable
# with no default: adding it does not rewrite the table nor lock it beyond the catalog change.
class AddConsentDeclaredAtToImportBatches < ActiveRecord::Migration[8.1]
  def change
    add_column :import_batches, :consent_declared_at, :datetime
  end
end
