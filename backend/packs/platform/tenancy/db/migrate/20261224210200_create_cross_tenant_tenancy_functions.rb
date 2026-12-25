# Public slugs are unique across organizations, and the operator lists all of them. Row level security forbids the
# application role reading across organizations, so these functions run as their owner and return only what is listed.
class CreateCrossTenantTenancyFunctions < ActiveRecord::Migration[8.1]
  # A function body as text, not BEGIN ATOMIC, so it holds no column dependency that would get in the way of a later
  # migration. pg_temp goes last in the search_path so a temporary table cannot stand in for a real one.
  OPTIONS = "LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp".freeze

  FUNCTIONS = {
    "cross_tenant_company_by_slug(text)" => [ "p_slug text", "SETOF public.companies", <<~SQL ],
      SELECT c.* FROM public.companies c WHERE c.slug = p_slug LIMIT 1
    SQL
    "cross_tenant_taken_slugs(text[])" => [ "p_slugs text[]", "SETOF character varying", <<~SQL ],
      SELECT c.slug FROM public.companies c WHERE c.slug = ANY (p_slugs)
    SQL
    "cross_tenant_organization_ids_by_slug(text)" => [ "p_pattern text", "SETOF uuid", <<~SQL ],
      SELECT c.organization_id FROM public.companies c WHERE c.slug ILIKE p_pattern
    SQL
    "cross_tenant_company_slugs(uuid[])" => [
      "p_organization_ids uuid[]", "TABLE(organization_id uuid, slug character varying, created_at timestamp without time zone)", <<~SQL ],
        SELECT c.organization_id, c.slug, c.created_at FROM public.companies c WHERE c.organization_id = ANY (p_organization_ids)
      SQL
    "cross_tenant_branch_counts(uuid[])" => [ "p_organization_ids uuid[]", "TABLE(organization_id uuid, branches_count bigint)", <<~SQL ]
      SELECT b.organization_id, count(*) FROM public.branches b
      WHERE b.organization_id = ANY (p_organization_ids) GROUP BY b.organization_id
    SQL
  }.freeze

  def up
    safety_assured do
      FUNCTIONS.each do |signature, (arguments, returns, body)|
        execute "CREATE FUNCTION public.#{signature[/\A\w+/]}(#{arguments}) RETURNS #{returns} #{OPTIONS} AS $$ #{body} $$"
      end
    end
  end

  def down
    safety_assured { FUNCTIONS.each_key { |signature| execute "DROP FUNCTION public.#{signature}" } }
  end
end
