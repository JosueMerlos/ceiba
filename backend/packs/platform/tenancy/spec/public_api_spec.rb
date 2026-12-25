require "rails_helper"

# Tenancy's public API is SMALL on purpose: internal models and services are private and packwerk (privacy) blocks outside
# access. Adding something to app/public is a design decision: this spec forces it to be made consciously.
RSpec.describe "API pública de tenancy" do
  let(:public_files) do
    Rails.root.join("packs/platform/tenancy/app/public").glob("**/*.rb").map { |file| file.relative_path_from(Rails.root.join("packs/platform/tenancy/app/public")).to_s }
  end

  it "expone solo with_context, el contexto, la provisión (y altas adicionales, la edición de una sucursal y la suspensión, el dato inicial de ausencias y el bloqueo), el Directory de lectura (y el de búsqueda pública por slug), el validador de archivos de marca y su tabla de imágenes, los serializers y los errores de dominio" do
    expect(public_files).to contain_exactly(
      "tenancy.rb", "tenancy/context.rb", "tenancy/provision_organization.rb", "tenancy/add_company.rb", "tenancy/add_branch.rb", "tenancy/update_branch.rb",
      "tenancy/change_organization_status.rb", "tenancy/lock_organization.rb", "tenancy/slug_availability.rb", "tenancy/operator_directory.rb", "tenancy/suspension_invalid.rb",
      "tenancy/change_no_show_baseline.rb", "tenancy/no_show_baseline_invalid.rb", "tenancy/business_time_zone.rb",
      "tenancy/error.rb", "tenancy/inconsistent_context.rb", "tenancy/provisioning_failed.rb",
      "tenancy/tenant_write_guard.rb", "tenancy/tenant_mismatch.rb", "tenancy/tenant_is_immutable.rb",
      "tenancy/directory.rb", "tenancy/public_directory.rb", "tenancy/branding_file.rb", "tenancy/branding_assets.rb", "tenancy/branding_serializer.rb", "tenancy/message_branding.rb", "tenancy/organization_serializer.rb", "tenancy/organization_summary_serializer.rb", "tenancy/company_serializer.rb", "tenancy/branch_serializer.rb"
    )
  end

  it "los modelos y servicios internos no están en app/public" do
    expect(public_files).not_to include(a_string_matching(%r{\Atenancy/(organization|company|branch|failure_translator)\.rb\z}))
  end
end
