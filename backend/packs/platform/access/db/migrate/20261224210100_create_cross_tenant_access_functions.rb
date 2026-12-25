# What must be read before, or across, organizations: which ones a user belongs to, who owns them and whose API key arrived.
# Row level security forbids the application role all of it, so each function runs as its owner and returns only the
# columns its caller uses. The caller passes ids it has already authorized.
class CreateCrossTenantAccessFunctions < ActiveRecord::Migration[8.1]
  # A function body as text, not BEGIN ATOMIC, so it holds no column dependency that would get in the way of a later
  # migration. pg_temp goes last in the search_path so a temporary table cannot stand in for a real one.
  OPTIONS = "LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp".freeze

  FUNCTIONS = {
    "cross_tenant_user_organization_ids(uuid)" => [ "p_user_id uuid", "SETOF uuid", <<~SQL ],
      SELECT DISTINCT m.organization_id FROM public.memberships m WHERE m.user_id = p_user_id
    SQL
    "cross_tenant_user_holds_role(uuid, text[])" => [ "p_user_id uuid, p_role_keys text[]", "boolean", <<~SQL ],
      SELECT EXISTS (
        SELECT 1 FROM public.memberships m JOIN public.roles r ON r.id = m.role_id
        WHERE m.user_id = p_user_id AND r.key = ANY (p_role_keys)
      )
    SQL
    "cross_tenant_organization_owners(uuid[])" => [
      "p_organization_ids uuid[]", "TABLE(organization_id uuid, user_id uuid, created_at timestamp without time zone)", <<~SQL ],
        SELECT m.organization_id, m.user_id, m.created_at
        FROM public.memberships m JOIN public.roles r ON r.id = m.role_id
        WHERE r.key = 'org_owner' AND m.organization_id = ANY (p_organization_ids)
      SQL
    "cross_tenant_organization_ids_owned_by(uuid[])" => [ "p_user_ids uuid[]", "SETOF uuid", <<~SQL ],
      SELECT DISTINCT m.organization_id
      FROM public.memberships m JOIN public.roles r ON r.id = m.role_id
      WHERE r.key = 'org_owner' AND m.user_id = ANY (p_user_ids)
    SQL
    "cross_tenant_owner_invitations(uuid[])" => [
      "p_organization_ids uuid[]",
      "TABLE(id uuid, organization_id uuid, role_id uuid, email character varying, full_name character varying, " \
      "expires_at timestamp without time zone, accepted_at timestamp without time zone, revoked_at timestamp without time zone)",
      <<~SQL ],
        SELECT i.id, i.organization_id, i.role_id, i.email, i.full_name, i.expires_at, i.accepted_at, i.revoked_at
        FROM public.invitations i JOIN public.roles r ON r.id = i.role_id
        WHERE r.key = 'org_owner' AND i.organization_id = ANY (p_organization_ids)
          AND i.accepted_at IS NULL AND i.revoked_at IS NULL
      SQL
    "cross_tenant_organization_ids_awaiting_owner()" => [ "", "SETOF uuid", <<~SQL ],
      SELECT i.organization_id FROM public.invitations i JOIN public.roles r ON r.id = i.role_id
      WHERE r.key = 'org_owner' AND i.accepted_at IS NULL AND i.revoked_at IS NULL
    SQL
    # Expiry is left to the caller, which compares it with the application's clock.
    "cross_tenant_active_api_key(text)" => [
      "p_token_digest text",
      "TABLE(id uuid, organization_id uuid, scopes text[], last_used_at timestamp without time zone, " \
      "expires_at timestamp without time zone, revoked_at timestamp without time zone)", <<~SQL ]
        SELECT k.id, k.organization_id, k.scopes, k.last_used_at, k.expires_at, k.revoked_at
        FROM public.api_keys k WHERE k.token_digest = p_token_digest AND k.revoked_at IS NULL
        LIMIT 1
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
