# The relay and the lag measurement read the outbox of every organization, which row level security forbids the application
# role. These functions run as their owner, so they read only what is listed: never the payload.
class CreateCrossTenantOutboxFunctions < ActiveRecord::Migration[8.1]
  # A function body as text, not BEGIN ATOMIC, so it holds no column dependency that would get in the way of a later
  # migration. pg_temp goes last in the search_path so a temporary table cannot stand in for a real one.
  CLAIM = <<~SQL.freeze
    CREATE FUNCTION public.cross_tenant_outbox_claim(p_limit integer)
    RETURNS TABLE(id uuid, organization_id uuid, name character varying, published_at timestamp without time zone)
    LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT e.id, e.organization_id, e.name, e.published_at FROM public.outbox_events e
      WHERE e.published_at IS NULL
      ORDER BY e.id
      LIMIT LEAST(p_limit, 1000)
      FOR UPDATE SKIP LOCKED
    $$
  SQL

  LAG = <<~SQL.freeze
    CREATE FUNCTION public.cross_tenant_outbox_lag()
    RETURNS TABLE(pending bigint, oldest_occurred_at timestamp without time zone)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT (SELECT count(*) FROM public.outbox_events e WHERE e.published_at IS NULL),
             (SELECT e.occurred_at FROM public.outbox_events e WHERE e.published_at IS NULL ORDER BY e.id LIMIT 1)
    $$
  SQL

  def up
    safety_assured do
      execute CLAIM
      execute LAG
    end
  end

  def down
    safety_assured do
      execute "DROP FUNCTION public.cross_tenant_outbox_claim(integer)"
      execute "DROP FUNCTION public.cross_tenant_outbox_lag()"
    end
  end
end
