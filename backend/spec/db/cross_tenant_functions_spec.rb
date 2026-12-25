require "rails_helper"

# The functions that read across organizations run as their owner, which row security does not restrict. This list is the
# whole set the application may have: a new one, or a column more in one of them, needs review.
RSpec.describe "Funciones que leen entre organizaciones" do # rubocop:disable RSpec/DescribeClass
  let(:approved) do
    {
    "cross_tenant_active_api_key(text)" =>
      "TABLE(id uuid, organization_id uuid, scopes text[], last_used_at timestamp without time zone, expires_at timestamp without time zone, revoked_at timestamp without time zone)",
    "cross_tenant_branch_counts(uuid[])" => "TABLE(organization_id uuid, branches_count bigint)",
    "cross_tenant_company_by_slug(text)" => "SETOF companies",
    "cross_tenant_company_slugs(uuid[])" => "TABLE(organization_id uuid, slug character varying, created_at timestamp without time zone)",
    "cross_tenant_organization_ids_awaiting_owner()" => "SETOF uuid",
    "cross_tenant_organization_ids_by_slug(text)" => "SETOF uuid",
    "cross_tenant_organization_ids_owned_by(uuid[])" => "SETOF uuid",
    "cross_tenant_organization_owners(uuid[])" => "TABLE(organization_id uuid, user_id uuid, created_at timestamp without time zone)",
    "cross_tenant_outbox_claim(integer)" => "TABLE(id uuid, organization_id uuid, name character varying, published_at timestamp without time zone)",
    "cross_tenant_outbox_lag()" => "TABLE(pending bigint, oldest_occurred_at timestamp without time zone)",
    "cross_tenant_owner_invitations(uuid[])" =>
      "TABLE(id uuid, organization_id uuid, role_id uuid, email character varying, full_name character varying, " \
      "expires_at timestamp without time zone, accepted_at timestamp without time zone, revoked_at timestamp without time zone)",
    "cross_tenant_taken_slugs(text[])" => "SETOF character varying",
    "cross_tenant_user_holds_role(uuid,text[])" => "boolean",
    "cross_tenant_user_organization_ids(uuid)" => "SETOF uuid"
    }
  end

  # The company the public page serves is the whole row, so a new column of companies reaches an anonymous reader: listed
  # here to be noticed.
  let(:company_columns) do
    %w[id organization_id name slug business_type currency locale status created_at updated_at brand_name tagline
       primary_color secondary_color accent_color font_choice]
  end

  let(:authorized_callers) do
    %w[
    packs/platform/events/app/services/events/relay.rb
    packs/platform/events/app/services/events/outbox_lag.rb
    packs/platform/access/app/services/access/membership_directory.rb
    packs/platform/access/app/services/access/api_key_lookup.rb
    packs/platform/tenancy/app/public/tenancy/public_directory.rb
    packs/platform/tenancy/app/public/tenancy/slug_availability.rb
    packs/platform/backoffice/app/services/backoffice/organization_directory.rb
    ]
  end

  def connection = ApplicationRecord.connection

  # Every SECURITY DEFINER function of the schema that is not part of an extension.
  def definer_functions
    connection.select_all(<<~SQL).to_a
      SELECT p.oid::regprocedure::text AS signature, pg_get_function_result(p.oid) AS result, pg_get_userbyid(p.proowner) AS owner,
             array_to_string(p.proconfig, ';') AS config, l.lanname AS language, p.prosrc AS source
      FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
      WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.classid = 'pg_proc'::regclass AND d.deptype = 'e')
    SQL
  end

  it "son exactamente las aprobadas, con las columnas aprobadas" do
    expect(definer_functions.to_h { [ it["signature"], it["result"] ] }).to eq(approved)
  end

  it "la fila de empresa que entrega el enlace público tiene las columnas revisadas" do
    expect(connection.select_all("SELECT * FROM cross_tenant_company_by_slug(NULL)").columns).to eq(company_columns)
  end

  it "pertenecen a app_owner, fijan el search_path y no arman SQL dinámico" do
    definer_functions.each do |function|
      expect(function.slice("owner", "config", "language"))
        .to eq({ "owner" => "app_owner", "config" => "search_path=pg_catalog, public, pg_temp", "language" => "sql" }), function["signature"]
      expect(function["source"]).not_to match(/\bexecute\b|\bformat\s*\(|quote_(ident|literal|nullable)/i), function["signature"]
    end
  end

  it "solo las llaman los lectores autorizados" do
    callers = Dir.glob("{app,lib,config,packs/*/*/app,packs/*/*/lib,packs/*/*/config}/**/*.{rb,rake}", base: Rails.root)
                 .select { |path| Rails.root.join(path).read.match?(/cross_tenant_[a-z]+(_[a-z]+)*\(/) }

    expect(callers).to match_array(authorized_callers)
  end
end
