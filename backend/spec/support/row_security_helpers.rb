# Turns row level security on for one example and puts each table back as it found it, so a spec never leaves the
# database less protected than it was. Needs real COMMITs around it (use_transactional_tests = false): the ALTER TABLE
# runs on the owner's own connection and would wait for the locks of an open example transaction.
module RowSecurityHelpers
  def with_row_security(*tables)
    disabled = tables.map(&:to_s).reject { |table| row_security_enabled?(table) }
    OwnerConnection.with { |owner| disabled.each { |table| owner.enable_tenant_rls(table) } }
    yield
  ensure
    OwnerConnection.with { |owner| disabled.to_a.each { |table| owner.disable_tenant_rls(table) } }
  end

  def row_security_enabled?(table)
    ApplicationRecord.connection.uncached do
      ApplicationRecord.connection.select_value("SELECT relrowsecurity FROM pg_class WHERE oid = #{ApplicationRecord.connection.quote(table)}::regclass")
    end
  end
end

RSpec.configure { |config| config.include RowSecurityHelpers }
