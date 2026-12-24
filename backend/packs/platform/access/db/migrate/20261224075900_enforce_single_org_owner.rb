# At most one org_owner per organization, enforced by the database whatever writes memberships. DEFERRED so that a
# transfer can promote one person and demote the other in the same transaction, in either order.
class EnforceSingleOrgOwner < ActiveRecord::Migration[8.1]
  # The lock serializes concurrent grants: without it neither transaction sees the other's uncommitted row. FOR NO KEY
  # UPDATE is compatible with the KEY SHARE every tenant INSERT takes through its organization FK. The count is a separate
  # statement so it gets a snapshot taken after the lock. The tenant setting is set here because the caller's context is
  # already gone at COMMIT, and row level security would otherwise hide the rows.
  FUNCTION = <<~SQL.freeze
    CREATE FUNCTION enforce_single_org_owner() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      previous_setting text;
      owners integer;
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM roles WHERE id = NEW.role_id AND key = 'org_owner') THEN
        RETURN NULL;
      END IF;

      previous_setting := current_setting('app.organization_id', true);
      PERFORM set_config('app.organization_id', NEW.organization_id::text, true);
      PERFORM 1 FROM organizations WHERE id = NEW.organization_id FOR NO KEY UPDATE;
      SELECT count(*) INTO owners FROM memberships m JOIN roles r ON r.id = m.role_id
        WHERE m.organization_id = NEW.organization_id AND r.key = 'org_owner';
      PERFORM set_config('app.organization_id', coalesce(previous_setting, ''), true);

      IF owners > 1 THEN
        RAISE EXCEPTION 'la organización % ya tiene dueño', NEW.organization_id
          USING ERRCODE = '23505', CONSTRAINT = 'single_org_owner';
      END IF;
      RETURN NULL;
    END
    $$
  SQL

  def up
    check_existing_owners!

    safety_assured do
      execute FUNCTION
      execute <<~SQL.squish
        CREATE CONSTRAINT TRIGGER enforce_single_org_owner AFTER INSERT OR UPDATE OF role_id, organization_id ON memberships
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_single_org_owner()
      SQL
    end
  end

  def down
    safety_assured do
      execute "DROP TRIGGER enforce_single_org_owner ON memberships"
      execute "DROP FUNCTION enforce_single_org_owner()"
    end
  end

  # Fails instead of choosing which owner to drop: that is a person's decision.
  def check_existing_owners!
    duplicated = select_values(<<~SQL.squish)
      SELECT m.organization_id FROM memberships m JOIN roles r ON r.id = m.role_id
      WHERE r.key = 'org_owner' GROUP BY m.organization_id HAVING count(*) > 1
    SQL
    raise "Organizaciones con más de un dueño (resuélvalas antes de migrar): #{duplicated.join(', ')}" if duplicated.any?
  end
end
