require "rails_helper"

# What the database alone guarantees when the application's own filtering fails: every statement here is plain SQL, with no
# default scope and no write guard, as `app_user`.
RSpec.describe "Seguridad por filas: la base aísla sin ayuda de la aplicación" do # rubocop:disable RSpec/DescribeClass
  def connection = ApplicationRecord.connection

  def organizations_seen(table) = connection.select_values("SELECT DISTINCT organization_id FROM #{table}")

  def writable_columns(table)
    connection.select_values(<<~SQL).map { |column| connection.quote_column_name(column) }.join(", ")
      SELECT attname FROM pg_attribute
      WHERE attrelid = #{connection.quote(table)}::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''
    SQL
  end

  # A new row built from an existing one, belonging to the organization given.
  def insert_copy(table, row_as_json, organization_id)
    row = JSON.parse(row_as_json).merge("id" => SecureRandom.uuid_v7, "organization_id" => organization_id)
    columns = writable_columns(table)

    savepoint do
      connection.execute("INSERT INTO #{table} (#{columns}) SELECT #{columns} FROM jsonb_populate_record(NULL::#{table}, #{connection.quote(row.to_json)}::jsonb)")
    end
  end

  TenantIsolation.models.each do |model|
    describe model.table_name do # rubocop:disable RSpec/MultipleMemoizedHelpers -- two organizations and one row in each
      let(:table) { model.table_name }
      let(:factory) { TenantIsolation.factory_for!(model).name }
      let(:organization_a) { create(:organization) }
      let(:organization_b) { create(:organization) }
      let!(:record_a) { create_in(organization_a, factory) }
      let!(:record_b) { create_in(organization_b, factory) }

      def row(id) = connection.select_value("SELECT to_jsonb(t)::text FROM #{table} t WHERE id = #{connection.quote(id)}")

      it "con el contexto de A, un SELECT sin filtros solo devuelve filas de A" do
        with_tenant(organization_a) do
          ActsAsTenant.without_tenant { expect(organizations_seen(table)).to eq([ organization_a.id ]) }
        end
      end

      it "sin organización en la conexión no devuelve ninguna fila, aunque las haya" do
        expect(with_tenant(organization_b) { organizations_seen(table) }).to include(organization_b.id)

        expect(organizations_seen(table)).to be_empty
      end

      it "rechaza insertar en A una fila de B" do
        foreign = with_tenant(organization_b) { row(record_b.id) }

        with_tenant(organization_a) do
          expect { insert_copy(table, foreign, organization_b.id) }.to raise_error(ActiveRecord::StatementInvalid, /row-level security/)
        end
      end

      unless TenantIsolation.skip_update_examples?(model)
        it "rechaza mover una fila propia a B" do
          with_tenant(organization_a) do
            move = "UPDATE #{table} SET organization_id = #{connection.quote(organization_b.id)} WHERE id = #{connection.quote(record_a.id)}"

            expect { savepoint { connection.update(move) } }.to raise_error(ActiveRecord::StatementInvalid, /row-level security/)
          end
        end

        it "un UPDATE sobre una fila de B no afecta nada" do
          with_tenant(organization_a) do
            expect(connection.update("UPDATE #{table} SET organization_id = organization_id WHERE id = #{connection.quote(record_b.id)}")).to eq(0)
          end
        end
      end

      unless TenantIsolation.skip_delete_examples?(model)
        it "un DELETE sobre una fila de B no afecta nada" do
          with_tenant(organization_a) do
            expect(connection.delete("DELETE FROM #{table} WHERE id = #{connection.quote(record_b.id)}")).to eq(0)
          end
        end
      end
    end
  end
end
